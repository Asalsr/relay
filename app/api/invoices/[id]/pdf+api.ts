import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { supabaseAdmin } from "../../../../lib/supabase-admin";
import {
  InvoiceDocument,
  type InvoicePdfData,
  type LineItem,
} from "../../../../lib/pdf/invoice";

// GET /api/invoices/[id]/pdf
//   Optional query params:
//     token=<portal_token>   → authenticate as that client (read-only)
//     userId=<uuid>          → authenticate as the freelancer who owns the invoice
//                              (in production this should be a JWT; for v1 we pass
//                              userId from the authenticated client which already has
//                              an RLS-checked Supabase session — the API uses service
//                              role to fetch, but verifies user_id matches)
//
// Returns: application/pdf
export async function GET(
  request: Request,
  { id }: { id: string },
): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const userId = url.searchParams.get("userId");

  if (!id) {
    return Response.json({ error: "Invoice id required" }, { status: 400 });
  }
  if (!token && !userId) {
    return Response.json(
      { error: "Either token or userId must be provided" },
      { status: 401 },
    );
  }

  // Fetch invoice with the relations we need for the PDF.
  const { data: invoice, error: invErr } = await supabaseAdmin
    .from("invoices")
    .select(
      `id, user_id, client_id, invoice_number, line_items, subtotal, tax_rate,
       tax_amount, total, currency, status, due_date, paid_at, notes, created_at,
       stripe_payment_link_url, discount_amount, discount_type, discount_label`,
    )
    .eq("id", id)
    .single();

  if (invErr || !invoice) {
    return Response.json({ error: "Invoice not found" }, { status: 404 });
  }

  // Authorization: client via portal_token must own this invoice's client.
  // Freelancer via userId must be the invoice owner.
  if (token) {
    const { data: client } = await supabaseAdmin
      .from("clients")
      .select("id")
      .eq("portal_token", token)
      .single();
    if (!client || client.id !== invoice.client_id) {
      return Response.json({ error: "Unauthorized" }, { status: 403 });
    }
  } else if (userId && userId !== invoice.user_id) {
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  }

  // Pull related records for the PDF body.
  const [businessRes, clientRes] = await Promise.all([
    supabaseAdmin
      .from("users")
      .select(
        "email, full_name, business_name, business_logo_url, business_address, business_tax_id, language",
      )
      .eq("id", invoice.user_id)
      .single(),
    supabaseAdmin
      .from("clients")
      .select("name, email, company, language")
      .eq("id", invoice.client_id)
      .single(),
  ]);

  if (businessRes.error || !businessRes.data) {
    return Response.json({ error: "Business profile missing" }, { status: 500 });
  }

  const business = businessRes.data;
  const client = clientRes.data ?? {
    name: "Client",
    email: null,
    company: null,
    language: "en",
  };

  // Invoice language: prefer the client's language so the recipient can read it.
  // Fall back to the freelancer's, then English.
  const language = ((client.language ||
    business.language ||
    "en") as "en" | "it" | "sv" | "fa");

  const data: InvoicePdfData = {
    invoice: {
      invoice_number: invoice.invoice_number,
      line_items: (invoice.line_items ?? []) as LineItem[],
      subtotal: Number(invoice.subtotal ?? 0),
      tax_rate: Number(invoice.tax_rate ?? 0),
      tax_amount: Number(invoice.tax_amount ?? 0),
      total: Number(invoice.total ?? 0),
      currency: invoice.currency ?? "EUR",
      status: invoice.status ?? "draft",
      due_date: invoice.due_date,
      paid_at: invoice.paid_at,
      notes: invoice.notes,
      created_at: invoice.created_at,
      stripe_payment_link_url: invoice.stripe_payment_link_url,
      discount_amount: invoice.discount_amount,
      discount_type: invoice.discount_type as "flat" | "percent" | null,
      discount_label: invoice.discount_label,
    },
    business: {
      name:
        business.business_name ||
        business.full_name ||
        business.email?.split("@")[0] ||
        "Freelancer",
      email: business.email,
      logo_url: business.business_logo_url,
      address: business.business_address,
      tax_id: business.business_tax_id,
    },
    client: {
      name: client.name,
      email: client.email,
      company: client.company,
      address: null,
      tax_id: null,
    },
    language,
  };

  let pdfBuffer: Buffer;
  try {
    pdfBuffer = await renderToBuffer(React.createElement(InvoiceDocument, data));
  } catch (e) {
    console.error("[invoice-pdf] render failed", e);
    return Response.json(
      { error: "Could not generate PDF" },
      { status: 500 },
    );
  }

  const filename = `${(invoice.invoice_number ?? "invoice").replace(/[^a-z0-9_-]/gi, "_")}.pdf`;

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, max-age=0, must-revalidate",
    },
  });
}
