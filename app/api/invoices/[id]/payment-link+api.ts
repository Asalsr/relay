import Stripe from "stripe";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

async function notifyClient(clientId: string, invoiceId: string): Promise<void> {
  // Call the notify-client endpoint server-to-server. We construct an absolute
  // URL because Expo Router server routes don't share a base URL with the
  // serverless function runtime. EXPO_PUBLIC_APP_URL is set in prod;
  // VERCEL_URL covers Vercel preview environments.
  const base =
    process.env.EXPO_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "http://localhost:8081";
  await fetch(`${base.replace(/\/$/, "")}/api/notify-client`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId,
      kind: "new_invoice",
      refId: invoiceId,
    }),
  });
}

const stripeSecret = process.env.STRIPE_SECRET_KEY;

type LineItem = {
  description: string;
  quantity: number;
  unit_price: number;
};

export async function POST(
  _request: Request,
  { id }: { id: string },
) {
  if (!stripeSecret) {
    return Response.json(
      { error: "Stripe is not configured (STRIPE_SECRET_KEY missing)" },
      { status: 500 },
    );
  }
  if (!id) {
    return Response.json({ error: "Missing invoice id" }, { status: 400 });
  }

  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, user_id, client_id, invoice_number, line_items, tax_amount, currency, status, stripe_payment_link_url, discount_amount, discount_type, discount_label, users(stripe_account_id, stripe_charges_enabled, stripe_tax_enabled)",
    )
    .eq("id", id)
    .single();

  if (error || !invoice) {
    return Response.json({ error: "Invoice not found" }, { status: 404 });
  }
  if (invoice.status === "paid" || invoice.status === "cancelled") {
    return Response.json(
      { error: `Invoice is ${invoice.status}; cannot create a link.` },
      { status: 400 },
    );
  }

  // Connected account check — every payment must land in the freelancer's
  // own Stripe account, not the platform's. If they haven't connected yet,
  // refuse the request and tell them to do so via Settings.
  const owner = (invoice as any).users as
    | {
        stripe_account_id: string | null;
        stripe_charges_enabled: boolean;
        stripe_tax_enabled: boolean | null;
      }
    | null;
  const stripeAccount = owner?.stripe_account_id;
  const useStripeTax = Boolean(owner?.stripe_tax_enabled);
  if (!stripeAccount) {
    return Response.json(
      {
        error:
          "You haven't connected a Stripe account yet. Open Settings → Payments and connect Stripe before sending invoices.",
        code: "stripe_not_connected",
      },
      { status: 400 },
    );
  }
  if (!owner?.stripe_charges_enabled) {
    return Response.json(
      {
        error:
          "Your Stripe account hasn't finished onboarding. Open Settings → Payments and complete the remaining steps.",
        code: "stripe_charges_disabled",
      },
      { status: 400 },
    );
  }

  // If a link already exists, return it instead of creating a new one.
  if (invoice.stripe_payment_link_url) {
    return Response.json({
      url: invoice.stripe_payment_link_url,
      reused: true,
    });
  }

  const stripe = new Stripe(stripeSecret);
  const currency = (invoice.currency || "EUR").toLowerCase();
  const lineItems = (invoice.line_items as LineItem[]) ?? [];
  if (lineItems.length === 0) {
    return Response.json(
      { error: "Invoice has no line items" },
      { status: 400 },
    );
  }

  try {
    // All Stripe API calls below run *on behalf of* the freelancer's connected
    // account by passing { stripeAccount }. The created Price + Payment Link
    // live on their account, and any payment is charged into their balance —
    // not the platform's.
    const stripeOpts = { stripeAccount };

    // When Stripe Tax is enabled, prices need tax_behavior so Stripe knows
    // whether to add VAT/sales-tax on top of (exclusive) or extract it from
    // (inclusive) the listed amount. Default to exclusive — most freelancers
    // present "net" prices and add VAT at checkout.
    const taxBehavior: "exclusive" | undefined = useStripeTax
      ? "exclusive"
      : undefined;

    const stripeLines = await Promise.all(
      lineItems.map(async (li) => {
        const price = await stripe.prices.create(
          {
            currency,
            unit_amount: Math.round(li.unit_price * 100),
            ...(taxBehavior ? { tax_behavior: taxBehavior } : {}),
            product_data: { name: li.description },
          },
          stripeOpts,
        );
        return { price: price.id, quantity: li.quantity };
      }),
    );

    // Discount line: a negative-priced Stripe Price isn't allowed, so we
    // model the discount as its own Stripe Coupon attached to the Payment
    // Link instead. This keeps invoice line items intact for accounting.
    let stripeDiscount: { coupon: string } | undefined;
    const rawDiscount = Number(invoice.discount_amount ?? 0);
    if (rawDiscount > 0) {
      try {
        const coupon = await stripe.coupons.create(
          invoice.discount_type === "percent"
            ? {
                percent_off: Math.min(100, rawDiscount),
                duration: "once",
                name:
                  invoice.discount_label ||
                  `Discount ${rawDiscount}%`,
              }
            : {
                amount_off: Math.round(rawDiscount * 100),
                currency,
                duration: "once",
                name: invoice.discount_label || "Discount",
              },
          stripeOpts,
        );
        stripeDiscount = { coupon: coupon.id };
      } catch (e) {
        console.warn("[payment-link] coupon create failed", e);
      }
    }

    // Skip our manually-computed tax line when Stripe Tax is on — Stripe will
    // compute and add the tax line itself at checkout based on the customer's
    // billing address.
    if (
      !useStripeTax &&
      invoice.tax_amount &&
      Number(invoice.tax_amount) > 0
    ) {
      const taxPrice = await stripe.prices.create(
        {
          currency,
          unit_amount: Math.round(Number(invoice.tax_amount) * 100),
          product_data: { name: "Tax" },
        },
        stripeOpts,
      );
      stripeLines.push({ price: taxPrice.id, quantity: 1 });
    }

    const paymentLink = await stripe.paymentLinks.create(
      {
        line_items: stripeLines,
        ...(stripeDiscount ? { discounts: [stripeDiscount] } : {}),
        ...(useStripeTax
          ? {
              automatic_tax: { enabled: true },
              tax_id_collection: { enabled: true },
            }
          : {}),
        metadata: {
          invoice_id: invoice.id,
          invoice_number: invoice.invoice_number ?? "",
        },
      },
      stripeOpts,
    );

    const { error: updateErr } = await supabaseAdmin
      .from("invoices")
      .update({
        stripe_payment_link_id: paymentLink.id,
        stripe_payment_link_url: paymentLink.url,
        status: invoice.status === "draft" ? "sent" : invoice.status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", invoice.id);

    if (updateErr) {
      return Response.json(
        { error: `Saved Stripe link but DB update failed: ${updateErr.message}` },
        { status: 500 },
      );
    }

    // Fire-and-forget: email the client that an invoice is waiting. Best-effort.
    notifyClient(invoice.client_id, invoice.id).catch((e) =>
      console.warn("[payment-link] notify failed", e),
    );

    return Response.json({ url: paymentLink.url, reused: false });
  } catch (e: any) {
    return Response.json(
      { error: e?.message ?? "Stripe error" },
      { status: 500 },
    );
  }
}
