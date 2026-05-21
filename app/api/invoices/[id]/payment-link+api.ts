import Stripe from "stripe";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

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
      "id, invoice_number, line_items, tax_amount, currency, status, stripe_payment_link_url",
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
    // Stripe requires existing Price IDs in paymentLinks.create. Create a
    // throw-away Price for each line item (Stripe lets us inline product_data,
    // so no Product row is needed up front).
    const stripeLines = await Promise.all(
      lineItems.map(async (li) => {
        const price = await stripe.prices.create({
          currency,
          unit_amount: Math.round(li.unit_price * 100),
          product_data: { name: li.description },
        });
        return { price: price.id, quantity: li.quantity };
      }),
    );

    // Tax as a separate line so the buyer sees the breakdown.
    if (invoice.tax_amount && Number(invoice.tax_amount) > 0) {
      const taxPrice = await stripe.prices.create({
        currency,
        unit_amount: Math.round(Number(invoice.tax_amount) * 100),
        product_data: { name: "Tax" },
      });
      stripeLines.push({ price: taxPrice.id, quantity: 1 });
    }

    const paymentLink = await stripe.paymentLinks.create({
      line_items: stripeLines,
      metadata: {
        invoice_id: invoice.id,
        invoice_number: invoice.invoice_number ?? "",
      },
    });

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

    return Response.json({ url: paymentLink.url, reused: false });
  } catch (e: any) {
    return Response.json(
      { error: e?.message ?? "Stripe error" },
      { status: 500 },
    );
  }
}
