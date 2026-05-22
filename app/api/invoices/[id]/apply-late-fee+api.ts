// POST /api/invoices/[id]/apply-late-fee
// Body: { userId: string }
//
// Applies the configured late_fee_amount as an extra line item on the invoice
// and recalculates subtotal / tax / total. Idempotent on late_fee_applied_at.
//
// IMPORTANT: This does NOT regenerate the existing Stripe Payment Link.
// Payment Links are immutable after creation, so the freelancer needs to
// create a new link if they want the late fee reflected in the link.
// The detail screen will surface this clearly.

import { supabaseAdmin } from "../../../../lib/supabase-admin";

type LineItem = {
  description: string;
  quantity: number;
  unit_price: number;
};

const LATE_FEE_LABEL: Record<string, string> = {
  en: "Late fee",
  it: "Mora",
  sv: "Förseningsavgift",
  fa: "جریمه دیرکرد",
};

export async function POST(
  request: Request,
  { id }: { id: string },
): Promise<Response> {
  let body: { userId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { userId } = body;
  if (!userId) {
    return Response.json({ error: "userId required" }, { status: 400 });
  }

  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      `id, user_id, line_items, subtotal, tax_rate, tax_amount, total, currency,
       status, discount_amount, discount_type, late_fee_amount, late_fee_type,
       late_fee_applied_at, clients(language)`,
    )
    .eq("id", id)
    .single();
  if (error || !invoice) {
    return Response.json({ error: "Invoice not found" }, { status: 404 });
  }
  if (invoice.user_id !== userId) {
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  }
  if (invoice.late_fee_applied_at) {
    return Response.json(
      { error: "Late fee already applied" },
      { status: 400 },
    );
  }
  if (invoice.status === "paid" || invoice.status === "cancelled") {
    return Response.json(
      { error: `Invoice is ${invoice.status}` },
      { status: 400 },
    );
  }
  const feeAmount = Number(invoice.late_fee_amount ?? 0);
  if (!feeAmount || feeAmount <= 0) {
    return Response.json(
      {
        error:
          "No late fee configured for this invoice. Edit the draft to set one, or create a new invoice.",
        code: "late_fee_not_configured",
      },
      { status: 400 },
    );
  }

  // Compute the fee value in invoice currency.
  const baseSubtotal = Number(invoice.subtotal ?? 0);
  const baseDiscount =
    invoice.discount_type === "percent"
      ? baseSubtotal * (Number(invoice.discount_amount ?? 0) / 100)
      : Number(invoice.discount_amount ?? 0);
  const netBeforeFee = Math.max(0, baseSubtotal - baseDiscount);
  const feeValue =
    invoice.late_fee_type === "percent"
      ? round2(netBeforeFee * (feeAmount / 100))
      : round2(feeAmount);
  if (feeValue <= 0) {
    return Response.json(
      { error: "Computed late fee is zero" },
      { status: 400 },
    );
  }

  const lang = (invoice as any).clients?.language ?? "en";
  const label = LATE_FEE_LABEL[lang] ?? LATE_FEE_LABEL.en;

  const existingItems = Array.isArray(invoice.line_items)
    ? (invoice.line_items as LineItem[])
    : [];
  const newItems: LineItem[] = [
    ...existingItems,
    { description: label, quantity: 1, unit_price: feeValue },
  ];

  // Recalc totals — discount stays the same %, tax rate stays the same.
  const newSubtotal = round2(baseSubtotal + feeValue);
  const newDiscount =
    invoice.discount_type === "percent"
      ? round2(newSubtotal * (Number(invoice.discount_amount ?? 0) / 100))
      : round2(Math.min(Number(invoice.discount_amount ?? 0), newSubtotal));
  const netAfterDiscount = Math.max(0, newSubtotal - newDiscount);
  const taxRate = Number(invoice.tax_rate ?? 0);
  const newTaxAmount = round2(netAfterDiscount * (taxRate / 100));
  const newTotal = round2(netAfterDiscount + newTaxAmount);

  const { error: updateErr } = await supabaseAdmin
    .from("invoices")
    .update({
      line_items: newItems,
      subtotal: newSubtotal,
      tax_amount: newTaxAmount,
      total: newTotal,
      late_fee_applied_at: new Date().toISOString(),
      // Invalidate the Stripe link reference so detail UI knows to regenerate.
      stripe_payment_link_url: null,
      stripe_payment_link_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id);

  if (updateErr) {
    return Response.json({ error: updateErr.message }, { status: 500 });
  }

  return Response.json({
    ok: true,
    fee_applied: feeValue,
    new_total: newTotal,
  });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
