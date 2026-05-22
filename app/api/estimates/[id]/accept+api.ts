// POST /api/estimates/[id]/accept
// Body: { token: string, decision: 'accept' | 'decline' }
//
// Called from the public client portal when the client clicks Accept or
// Decline on an estimate. On accept, the estimate is marked accepted AND a
// new invoice is created with the same line items. The estimate row is
// flipped to status='converted' and converted_invoice_id is set. The
// freelancer is notified (push + email).
//
// We do NOT auto-create the Stripe Payment Link here — that requires the
// freelancer's Stripe Connect account to be wired and adding the link
// inline would slow the response. The freelancer reviews the new invoice
// and sends it from the app, same flow as creating an invoice manually.

import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { sendExpoPush } from "../../../../lib/push-server";
import { sendEmail, emailLayout, escapeHtml } from "../../../../lib/email";

export async function POST(
  request: Request,
  { id }: { id: string },
): Promise<Response> {
  let body: { token?: string; decision?: "accept" | "decline" };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { token, decision } = body;
  if (!id || !token || !decision) {
    return Response.json(
      { error: "id, token and decision are required" },
      { status: 400 },
    );
  }
  if (decision !== "accept" && decision !== "decline") {
    return Response.json({ error: "Invalid decision" }, { status: 400 });
  }

  const { data: client, error: clientErr } = await supabaseAdmin
    .from("clients")
    .select("id, name")
    .eq("portal_token", token)
    .single();
  if (clientErr || !client) {
    return Response.json({ error: "Invalid portal link" }, { status: 404 });
  }

  const { data: est, error: estErr } = await supabaseAdmin
    .from("estimates")
    .select(
      "id, user_id, client_id, project_id, estimate_number, line_items, subtotal, tax_rate, tax_amount, total, currency, status, discount_amount, discount_type, discount_label, notes",
    )
    .eq("id", id)
    .eq("client_id", client.id)
    .single();
  if (estErr || !est) {
    return Response.json(
      { error: "Estimate not found for this portal" },
      { status: 404 },
    );
  }

  if (est.status === "accepted" || est.status === "converted") {
    return Response.json(
      {
        ok: true,
        already: true,
        invoiceId: (est as any).converted_invoice_id ?? null,
      },
      { status: 200 },
    );
  }
  if (est.status === "declined") {
    return Response.json(
      { error: "This estimate has already been declined." },
      { status: 400 },
    );
  }
  if (est.status === "expired") {
    return Response.json(
      { error: "This estimate has expired. Ask the freelancer for a new one." },
      { status: 400 },
    );
  }
  if (est.status === "draft") {
    return Response.json(
      { error: "This estimate hasn't been sent yet." },
      { status: 400 },
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    null;

  if (decision === "decline") {
    await supabaseAdmin
      .from("estimates")
      .update({
        status: "declined",
        declined_at: new Date().toISOString(),
        client_decision_ip: ip,
        updated_at: new Date().toISOString(),
      })
      .eq("id", est.id);

    notifyFreelancer(est.user_id, est.id, est.estimate_number, client.name, "declined").catch(
      (e) => console.warn("[estimates/accept] decline notify failed", e),
    );
    return Response.json({ ok: true, status: "declined" });
  }

  // ACCEPT — mint a new invoice from the estimate.
  const invoiceNumber = await nextInvoiceNumber(est.user_id);
  const { data: newInv, error: invErr } = await supabaseAdmin
    .from("invoices")
    .insert({
      user_id: est.user_id,
      client_id: est.client_id,
      project_id: est.project_id,
      invoice_number: invoiceNumber,
      line_items: est.line_items,
      subtotal: est.subtotal,
      tax_rate: est.tax_rate,
      tax_amount: est.tax_amount,
      total: est.total,
      currency: est.currency,
      discount_amount: est.discount_amount,
      discount_type: est.discount_type,
      discount_label: est.discount_label,
      notes: est.notes,
      status: "draft",
    })
    .select("id")
    .single();
  if (invErr || !newInv) {
    return Response.json(
      { error: `Could not create invoice: ${invErr?.message}` },
      { status: 500 },
    );
  }

  await supabaseAdmin
    .from("estimates")
    .update({
      status: "converted",
      accepted_at: new Date().toISOString(),
      client_decision_ip: ip,
      converted_invoice_id: newInv.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", est.id);

  notifyFreelancer(
    est.user_id,
    est.id,
    est.estimate_number,
    client.name,
    "accepted",
    newInv.id,
  ).catch((e) => console.warn("[estimates/accept] accept notify failed", e));

  return Response.json({
    ok: true,
    status: "accepted",
    invoiceId: newInv.id,
  });
}

async function nextInvoiceNumber(userId: string): Promise<string> {
  const { data: existing } = await supabaseAdmin
    .from("invoices")
    .select("invoice_number")
    .eq("user_id", userId)
    .not("invoice_number", "is", null);
  const year = new Date().getFullYear();
  const usedNums = new Set<number>();
  for (const row of existing ?? []) {
    const m = (row.invoice_number ?? "").match(/(\d+)\s*$/);
    if (m) usedNums.add(parseInt(m[1], 10));
  }
  let n = (existing?.length ?? 0) + 1;
  while (usedNums.has(n)) n += 1;
  return `INV-${year}-${String(n).padStart(3, "0")}`;
}

async function notifyFreelancer(
  userId: string,
  estimateId: string,
  estimateRef: string | null,
  clientName: string,
  decision: "accepted" | "declined",
  invoiceId?: string,
): Promise<void> {
  const { data: owner } = await supabaseAdmin
    .from("users")
    .select("email, expo_push_token")
    .eq("id", userId)
    .single();
  if (!owner) return;

  const verb = decision === "accepted" ? "accepted" : "declined";
  const ref = estimateRef ?? "estimate";
  const title = `${clientName} ${verb} your estimate`;
  const bodyText =
    decision === "accepted"
      ? `${ref} accepted. A new draft invoice has been created — review and send it from the Invoices tab.`
      : `${ref} was declined. You can follow up with ${clientName} from the project.`;

  if (owner.expo_push_token) {
    await sendExpoPush({
      to: owner.expo_push_token,
      title,
      body: bodyText,
      data: {
        kind: decision === "accepted" ? "estimate_accepted" : "estimate_declined",
        estimateId,
        invoiceId,
      },
    });
  }

  if (owner.email) {
    const appUrl =
      process.env.EXPO_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      "https://relay.app";
    const target = invoiceId
      ? `${appUrl.replace(/\/$/, "")}/invoices/${invoiceId}`
      : `${appUrl.replace(/\/$/, "")}/estimates/${estimateId}`;
    const html = emailLayout({
      preview: title,
      body: `
        <h2 style="margin:0 0 8px;font-size:22px;color:#1D9E75;">${escapeHtml(title)}</h2>
        <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1A1A;">${escapeHtml(bodyText)}</p>
      `,
      cta: { label: invoiceId ? "Review invoice" : "View estimate", url: target },
    });
    await sendEmail({
      to: owner.email,
      subject: title,
      html,
      text: `${title}\n\n${bodyText}\n\n${target}`,
      userId,
      template: decision === "accepted"
        ? "estimate_accepted"
        : "estimate_declined",
      relatedId: estimateId,
    });
  }
}
