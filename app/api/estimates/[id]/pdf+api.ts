import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { supabaseAdmin } from "../../../../lib/supabase-admin";
import {
  InvoiceDocument,
  type InvoicePdfData,
  type LineItem,
} from "../../../../lib/pdf/invoice";

// GET /api/estimates/[id]/pdf
//   token=<portal_token>  → client read
//   userId=<uuid>         → freelancer read (must match estimate owner)
export async function GET(
  request: Request,
  { id }: { id: string },
): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const userId = url.searchParams.get("userId");

  if (!id) {
    return Response.json({ error: "Estimate id required" }, { status: 400 });
  }
  if (!token && !userId) {
    return Response.json(
      { error: "Either token or userId must be provided" },
      { status: 401 },
    );
  }

  const { data: est, error } = await supabaseAdmin
    .from("estimates")
    .select(
      `id, user_id, client_id, estimate_number, line_items, subtotal, tax_rate,
       tax_amount, total, currency, status, valid_until, notes, created_at,
       discount_amount, discount_type, discount_label`,
    )
    .eq("id", id)
    .single();
  if (error || !est) {
    return Response.json({ error: "Estimate not found" }, { status: 404 });
  }

  if (token) {
    const { data: client } = await supabaseAdmin
      .from("clients")
      .select("id")
      .eq("portal_token", token)
      .single();
    if (!client || client.id !== est.client_id) {
      return Response.json({ error: "Unauthorized" }, { status: 403 });
    }
  } else if (userId && userId !== est.user_id) {
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  }

  const [businessRes, clientRes] = await Promise.all([
    supabaseAdmin
      .from("users")
      .select(
        "email, full_name, business_name, business_logo_url, business_address, business_tax_id, language",
      )
      .eq("id", est.user_id)
      .single(),
    supabaseAdmin
      .from("clients")
      .select("name, email, company, language")
      .eq("id", est.client_id)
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
  const language = ((client.language ||
    business.language ||
    "en") as "en" | "it" | "sv" | "fa");

  const data: InvoicePdfData = {
    kind: "estimate",
    invoice: {
      invoice_number: est.estimate_number,
      line_items: (est.line_items ?? []) as LineItem[],
      subtotal: Number(est.subtotal ?? 0),
      tax_rate: Number(est.tax_rate ?? 0),
      tax_amount: Number(est.tax_amount ?? 0),
      total: Number(est.total ?? 0),
      currency: est.currency ?? "EUR",
      status: est.status ?? "draft",
      due_date: est.valid_until, // reused as "Valid until" in estimate mode
      paid_at: null,
      notes: est.notes,
      created_at: est.created_at,
      stripe_payment_link_url: null,
      discount_amount: est.discount_amount,
      discount_type: est.discount_type as "flat" | "percent" | null,
      discount_label: est.discount_label,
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
    console.error("[estimate-pdf] render failed", e);
    return Response.json(
      { error: "Could not generate PDF" },
      { status: 500 },
    );
  }

  const filename = `${(est.estimate_number ?? "estimate").replace(
    /[^a-z0-9_-]/gi,
    "_",
  )}.pdf`;

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, max-age=0, must-revalidate",
    },
  });
}
