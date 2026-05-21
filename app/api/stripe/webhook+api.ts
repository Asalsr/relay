import Stripe from "stripe";
import { supabaseAdmin } from "../../../lib/supabase-admin";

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

  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, status, invoice_number, total, currency, user_id, clients(name), users(expo_push_token)",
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

  // Notify the freelancer. Best-effort — don't fail the webhook if push fails.
  const pushToken = (invoice as any)?.users?.expo_push_token as
    | string
    | undefined;
  const clientName = (invoice as any)?.clients?.name ?? "A client";
  if (pushToken) {
    try {
      await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: pushToken,
          title: "Invoice paid",
          body: `${clientName} paid ${currencySymbol(invoice.currency)}${Number(invoice.total).toFixed(2)} (${invoice.invoice_number ?? "invoice"})`,
          sound: "default",
          data: { kind: "invoice_paid", invoiceId: invoice.id },
        }),
      });
    } catch (e) {
      console.warn("[stripe-webhook] push failed", e);
    }
  }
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
