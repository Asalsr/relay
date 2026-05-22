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
      `id, user_id, client_id, invoice_number, line_items, subtotal, tax_amount,
       total, currency, status, stripe_payment_link_url, stripe_payment_link_id,
       discount_amount, discount_type, discount_label,
       deposit_amount, deposit_type, deposit_link_url, deposit_link_id,
       deposit_paid_at,
       users(stripe_account_id, stripe_charges_enabled, stripe_tax_enabled)`,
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

  // Connected account check.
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

  const stripe = new Stripe(stripeSecret);
  const currency = (invoice.currency || "EUR").toLowerCase();
  const stripeOpts = { stripeAccount };
  const lineItems = (invoice.line_items as LineItem[]) ?? [];
  if (lineItems.length === 0) {
    return Response.json(
      { error: "Invoice has no line items" },
      { status: 400 },
    );
  }

  const total = Number(invoice.total ?? 0);
  const depositAmount = computeDepositValue(invoice);

  // Decide which phase we're in.
  //   Phase A: deposit configured AND not yet paid AND no deposit link yet
  //            → create deposit Payment Link for depositAmount
  //   Phase B: deposit configured AND already paid AND no balance link yet
  //            → create balance Payment Link for (total - depositAmount)
  //   Phase C: no deposit AND no link yet
  //            → create full Payment Link as before
  //   Edge: existing link present → return it (reuse)
  const needsDeposit =
    depositAmount > 0 && !invoice.deposit_paid_at && !invoice.deposit_link_url;
  const needsBalance =
    depositAmount > 0 &&
    !!invoice.deposit_paid_at &&
    !invoice.stripe_payment_link_url;
  const needsFull =
    depositAmount === 0 && !invoice.stripe_payment_link_url;

  // Reuse rules:
  //   - Active deposit link before payment? Return it.
  //   - Active balance/full link? Return it.
  if (depositAmount > 0 && !invoice.deposit_paid_at && invoice.deposit_link_url) {
    return Response.json({
      url: invoice.deposit_link_url,
      reused: true,
      phase: "deposit",
    });
  }
  if (invoice.stripe_payment_link_url) {
    return Response.json({
      url: invoice.stripe_payment_link_url,
      reused: true,
      phase:
        depositAmount > 0 && invoice.deposit_paid_at ? "balance" : "full",
    });
  }

  try {
    if (needsDeposit) {
      const url = await createDepositLink({
        stripe,
        stripeOpts,
        invoice,
        currency,
        depositAmount,
      });
      await supabaseAdmin
        .from("invoices")
        .update({
          deposit_link_id: url.id,
          deposit_link_url: url.url,
          status: invoice.status === "draft" ? "sent" : invoice.status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoice.id);

      notifyClient(invoice.client_id, invoice.id).catch((e) =>
        console.warn("[payment-link] notify failed", e),
      );
      return Response.json({ url: url.url, reused: false, phase: "deposit" });
    }

    if (needsBalance) {
      const balanceAmount = Math.max(0, total - depositAmount);
      if (balanceAmount <= 0) {
        // Deposit equals total — treat the invoice as paid.
        await supabaseAdmin
          .from("invoices")
          .update({
            status: "paid",
            paid_at:
              invoice.deposit_paid_at ?? new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", invoice.id);
        return Response.json({
          ok: true,
          paid: true,
          message: "Deposit covered the full invoice.",
        });
      }
      const url = await createBalanceLink({
        stripe,
        stripeOpts,
        invoice,
        currency,
        balanceAmount,
      });
      await supabaseAdmin
        .from("invoices")
        .update({
          stripe_payment_link_id: url.id,
          stripe_payment_link_url: url.url,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoice.id);

      notifyClient(invoice.client_id, invoice.id).catch((e) =>
        console.warn("[payment-link] notify failed", e),
      );
      return Response.json({ url: url.url, reused: false, phase: "balance" });
    }

    if (needsFull) {
      const url = await createFullLink({
        stripe,
        stripeOpts,
        invoice,
        currency,
        lineItems,
        useStripeTax,
      });
      await supabaseAdmin
        .from("invoices")
        .update({
          stripe_payment_link_id: url.id,
          stripe_payment_link_url: url.url,
          status: invoice.status === "draft" ? "sent" : invoice.status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invoice.id);

      notifyClient(invoice.client_id, invoice.id).catch((e) =>
        console.warn("[payment-link] notify failed", e),
      );
      return Response.json({ url: url.url, reused: false, phase: "full" });
    }

    return Response.json(
      {
        error:
          "Nothing to do — invoice already has the right link for its phase.",
      },
      { status: 400 },
    );
  } catch (e: any) {
    return Response.json(
      { error: e?.message ?? "Stripe error" },
      { status: 500 },
    );
  }
}

function computeDepositValue(invoice: any): number {
  const raw = Number(invoice.deposit_amount ?? 0);
  if (!raw || raw <= 0) return 0;
  if (invoice.deposit_type === "percent") {
    return round2(Number(invoice.total ?? 0) * (raw / 100));
  }
  return round2(Math.min(raw, Number(invoice.total ?? 0)));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function createDepositLink({
  stripe,
  stripeOpts,
  invoice,
  currency,
  depositAmount,
}: {
  stripe: Stripe;
  stripeOpts: { stripeAccount: string };
  invoice: any;
  currency: string;
  depositAmount: number;
}): Promise<{ id: string; url: string }> {
  const ref = invoice.invoice_number ?? "Invoice";
  const price = await stripe.prices.create(
    {
      currency,
      unit_amount: Math.round(depositAmount * 100),
      product_data: { name: `Deposit — ${ref}` },
    },
    stripeOpts,
  );
  const link = await stripe.paymentLinks.create(
    {
      line_items: [{ price: price.id, quantity: 1 }],
      metadata: {
        invoice_id: invoice.id,
        invoice_number: invoice.invoice_number ?? "",
        phase: "deposit",
      },
    },
    stripeOpts,
  );
  return { id: link.id, url: link.url };
}

async function createBalanceLink({
  stripe,
  stripeOpts,
  invoice,
  currency,
  balanceAmount,
}: {
  stripe: Stripe;
  stripeOpts: { stripeAccount: string };
  invoice: any;
  currency: string;
  balanceAmount: number;
}): Promise<{ id: string; url: string }> {
  const ref = invoice.invoice_number ?? "Invoice";
  const price = await stripe.prices.create(
    {
      currency,
      unit_amount: Math.round(balanceAmount * 100),
      product_data: { name: `Balance — ${ref}` },
    },
    stripeOpts,
  );
  const link = await stripe.paymentLinks.create(
    {
      line_items: [{ price: price.id, quantity: 1 }],
      metadata: {
        invoice_id: invoice.id,
        invoice_number: invoice.invoice_number ?? "",
        phase: "balance",
      },
    },
    stripeOpts,
  );
  return { id: link.id, url: link.url };
}

async function createFullLink({
  stripe,
  stripeOpts,
  invoice,
  currency,
  lineItems,
  useStripeTax,
}: {
  stripe: Stripe;
  stripeOpts: { stripeAccount: string };
  invoice: any;
  currency: string;
  lineItems: LineItem[];
  useStripeTax: boolean;
}): Promise<{ id: string; url: string }> {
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

  // Discount → Stripe Coupon attached to the link.
  let stripeDiscount: { coupon: string } | undefined;
  const rawDiscount = Number(invoice.discount_amount ?? 0);
  if (rawDiscount > 0) {
    try {
      const coupon = await stripe.coupons.create(
        invoice.discount_type === "percent"
          ? {
              percent_off: Math.min(100, rawDiscount),
              duration: "once",
              name: invoice.discount_label || `Discount ${rawDiscount}%`,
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

  const link = await stripe.paymentLinks.create(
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
        phase: "full",
      },
    },
    stripeOpts,
  );
  return { id: link.id, url: link.url };
}
