import Stripe from "stripe";
import { supabaseAdmin } from "../../../lib/supabase-admin";
import { sendExpoPush } from "../../../lib/push-server";
import { sendEmail, emailLayout, escapeHtml } from "../../../lib/email";

const stripeSecret = process.env.STRIPE_SECRET_KEY;
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

export async function POST(request: Request) {
  if (!stripeSecret) {
    return Response.json(
      { error: "STRIPE_SECRET_KEY is not configured" },
      { status: 500 },
    );
  }
  if (!webhookSecret) {
    return Response.json(
      { error: "STRIPE_WEBHOOK_SECRET is not configured" },
      { status: 500 },
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return Response.json({ error: "Missing stripe-signature" }, { status: 400 });
  }

  // The signature is computed over the exact raw request body. Read it as text
  // so the parser doesn't re-encode and invalidate the signature.
  const rawBody = await request.text();

  const stripe = new Stripe(stripeSecret);
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      webhookSecret,
    );
  } catch (e: any) {
    return Response.json(
      { error: `Signature verification failed: ${e?.message}` },
      { status: 400 },
    );
  }

  try {
    if (event.type === "checkout.session.completed") {
      await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session);
    } else if (event.type === "account.updated") {
      await handleAccountUpdated(event.data.object as Stripe.Account);
    } else if (
      event.type === "charge.refunded" ||
      event.type === "charge.refund.updated"
    ) {
      await handleChargeRefunded(event.data.object as Stripe.Charge);
    }
    // Other event types are logged but acknowledged so Stripe stops retrying.
  } catch (e: any) {
    console.error("[stripe-webhook] handler failed", e);
    return Response.json(
      { error: e?.message ?? "Handler error" },
      { status: 500 },
    );
  }

  return Response.json({ received: true });
}

// account.updated arrives whenever a connected freelancer's Stripe account
// changes state — most importantly, when they complete Express onboarding and
// charges_enabled flips true. Mirror that into our users row so the rest of
// the app gates correctly without needing an /api/stripe/account-status poll.
async function handleAccountUpdated(account: Stripe.Account) {
  const accountId = account.id;
  const chargesEnabled = Boolean(account.charges_enabled);
  const { error } = await supabaseAdmin
    .from("users")
    .update({ stripe_charges_enabled: chargesEnabled })
    .eq("stripe_account_id", accountId);
  if (error) {
    console.warn(
      "[stripe-webhook] account.updated db update failed",
      accountId,
      error.message,
    );
  }
}

// When a charge is refunded, flip the matching invoice back from "paid" to
// "cancelled". We match via payment_intent_id which we stored at payment time.
async function handleChargeRefunded(charge: Stripe.Charge) {
  if (!charge.refunded && (charge.amount_refunded ?? 0) === 0) return;
  const paymentIntentId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id;
  if (!paymentIntentId) return;
  const { error } = await supabaseAdmin
    .from("invoices")
    .update({
      status: "cancelled",
      paid_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("stripe_payment_intent_id", paymentIntentId);
  if (error) {
    console.warn(
      "[stripe-webhook] refund flip failed",
      paymentIntentId,
      error.message,
    );
  }
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return;

  const paymentLinkId =
    typeof session.payment_link === "string"
      ? session.payment_link
      : session.payment_link?.id;
  if (!paymentLinkId) {
    console.warn(
      "[stripe-webhook] checkout.session.completed without payment_link",
      session.id,
    );
    return;
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? null;

  // Deposit phase? Match by deposit_link_id and only mark the deposit paid.
  const depositMatch = await supabaseAdmin
    .from("invoices")
    .select(
      "id, status, deposit_paid_at, deposit_amount, deposit_type, total, currency, user_id, invoice_number, client_id, clients(name), users(email, full_name, business_name, expo_push_token)",
    )
    .eq("deposit_link_id", paymentLinkId)
    .maybeSingle();
  if (depositMatch.data && !depositMatch.error) {
    await handleDepositCompleted(
      depositMatch.data as any,
      paymentIntentId,
      session,
    );
    return;
  }

  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, status, invoice_number, total, currency, user_id, client_id, clients(name), users(email, full_name, business_name, expo_push_token)",
    )
    .eq("stripe_payment_link_id", paymentLinkId)
    .single();

  if (error || !invoice) {
    console.warn(
      "[stripe-webhook] no matching invoice for payment_link",
      paymentLinkId,
    );
    return;
  }

  if (invoice.status === "paid") {
    // Already paid (likely a redelivered event). No-op.
    return;
  }

  const paidAtIso =
    typeof session.created === "number"
      ? new Date(session.created * 1000).toISOString()
      : new Date().toISOString();

  const { error: updateErr } = await supabaseAdmin
    .from("invoices")
    .update({
      status: "paid",
      paid_at: paidAtIso,
      stripe_payment_intent_id: paymentIntentId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id);

  if (updateErr) {
    throw new Error(`Could not flip invoice ${invoice.id} to paid: ${updateErr.message}`);
  }

  // Notify the freelancer (push + email). Notify the client with a receipt.
  // All best-effort — don't fail the webhook on any of these.
  const owner = (invoice as any)?.users as
    | {
        email: string | null;
        full_name: string | null;
        business_name: string | null;
        expo_push_token: string | null;
      }
    | null;
  const clientName = (invoice as any)?.clients?.name ?? "A client";
  const amountStr = `${currencySymbol(invoice.currency)}${Number(invoice.total).toFixed(2)}`;
  const invoiceRef = invoice.invoice_number ?? "invoice";

  if (owner?.expo_push_token) {
    await sendExpoPush({
      to: owner.expo_push_token,
      title: "Invoice paid",
      body: `${clientName} paid ${amountStr} (${invoiceRef})`,
      data: { kind: "invoice_paid", invoiceId: invoice.id },
    });
  }

  if (owner?.email) {
    notifyFreelancerOfPayment({
      to: owner.email,
      userId: invoice.user_id,
      invoiceId: invoice.id,
      invoiceRef,
      amountStr,
      clientName,
    }).catch((e) => console.warn("[stripe-webhook] freelancer email failed", e));
  }

  // Receipt email to the client.
  notifyClientReceipt(invoice.client_id, invoice.id).catch((e) =>
    console.warn("[stripe-webhook] client receipt failed", e),
  );
}

async function handleDepositCompleted(
  invoice: any,
  paymentIntentId: string | null,
  session: Stripe.Checkout.Session,
): Promise<void> {
  if (invoice.deposit_paid_at) return; // already processed

  const paidAt =
    typeof session.created === "number"
      ? new Date(session.created * 1000).toISOString()
      : new Date().toISOString();

  await supabaseAdmin
    .from("invoices")
    .update({
      deposit_paid_at: paidAt,
      deposit_payment_intent_id: paymentIntentId,
      // Clear deposit link so the freelancer can create the balance link.
      deposit_link_id: null,
      deposit_link_url: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id);

  // Compute deposit value for the notification email.
  const depositVal =
    invoice.deposit_type === "percent"
      ? round2(Number(invoice.total) * (Number(invoice.deposit_amount) / 100))
      : Number(invoice.deposit_amount);
  const balanceVal = round2(Math.max(0, Number(invoice.total) - depositVal));

  const symbol = currencySymbol(invoice.currency);
  const amountStr = `${symbol}${depositVal.toFixed(2)}`;
  const balanceStr = `${symbol}${balanceVal.toFixed(2)}`;
  const clientName = (invoice as any)?.clients?.name ?? "A client";
  const ref = invoice.invoice_number ?? "invoice";

  const owner = (invoice as any)?.users as
    | {
        email: string | null;
        expo_push_token: string | null;
        full_name: string | null;
        business_name: string | null;
      }
    | null;

  if (owner?.expo_push_token) {
    await sendExpoPush({
      to: owner.expo_push_token,
      title: `Deposit received: ${amountStr}`,
      body: `${clientName} paid the deposit on ${ref}. Tap "Create balance link" to invoice the remaining ${balanceStr}.`,
      data: { kind: "deposit_paid", invoiceId: invoice.id },
    });
  }

  if (owner?.email) {
    const appUrl =
      process.env.EXPO_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      "https://relay.app";
    const invoiceUrl = `${appUrl.replace(/\/$/, "")}/invoices/${invoice.id}`;
    const subject = `Deposit received: ${amountStr}`;
    const html = emailLayout({
      preview: subject,
      body: `
        <h2 style="margin:0 0 8px;font-size:22px;color:#1D9E75;">💰 Deposit in</h2>
        <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1A1A;">
          ${escapeHtml(clientName)} just paid the ${escapeHtml(amountStr)} deposit on <strong>${escapeHtml(ref)}</strong>.
          The remaining ${escapeHtml(balanceStr)} is ready to invoice — tap "Create balance link" to send the balance payment link.
        </p>
      `,
      cta: { label: "Open invoice", url: invoiceUrl },
    });
    sendEmail({
      to: owner.email,
      subject,
      html,
      text: `${clientName} paid the ${amountStr} deposit on ${ref}. Balance due: ${balanceStr}. ${invoiceUrl}`,
      userId: invoice.user_id,
      template: "freelancer_deposit_paid",
      relatedId: invoice.id,
    }).catch((e) =>
      console.warn("[stripe-webhook] deposit email failed", e),
    );
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function notifyFreelancerOfPayment(args: {
  to: string;
  userId: string;
  invoiceId: string;
  invoiceRef: string;
  amountStr: string;
  clientName: string;
}): Promise<void> {
  const appUrl =
    process.env.EXPO_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "https://relay.app";
  const invoiceUrl = `${appUrl.replace(/\/$/, "")}/invoices/${args.invoiceId}`;

  const subject = `${args.amountStr} just landed`;
  const html = emailLayout({
    preview: `${args.clientName} paid ${args.invoiceRef}`,
    body: `
      <h2 style="margin:0 0 8px;font-size:24px;color:#1D9E75;">🎉 ${escapeHtml(args.amountStr)} just landed</h2>
      <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1A1A;">
        ${escapeHtml(args.clientName)} just paid invoice <strong>${escapeHtml(args.invoiceRef)}</strong>.
        Stripe will deposit the funds to your bank in 2–7 business days.
      </p>
    `,
    cta: { label: "View invoice", url: invoiceUrl },
  });
  await sendEmail({
    to: args.to,
    subject,
    html,
    text: `${args.clientName} paid ${args.invoiceRef} (${args.amountStr}). View: ${invoiceUrl}`,
    userId: args.userId,
    template: "freelancer_invoice_paid",
    relatedId: args.invoiceId,
  });
}

async function notifyClientReceipt(
  clientId: string,
  invoiceId: string,
): Promise<void> {
  const base =
    process.env.EXPO_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "http://localhost:8081";
  await fetch(`${base.replace(/\/$/, "")}/api/notify-client`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId,
      kind: "invoice_paid_receipt",
      refId: invoiceId,
    }),
  });
}

function currencySymbol(code: string | null | undefined): string {
  switch ((code ?? "EUR").toUpperCase()) {
    case "USD":
      return "$";
    case "GBP":
      return "£";
    case "SEK":
      return "kr ";
    default:
      return "€";
  }
}
