// POST /api/proposals/[id]/decide
// Body: { token: string, decision: 'accept' | 'decline', selectedOptionId?: string }
//
// Called from the public client portal when the client clicks Accept or
// Decline on a proposal. On accept, selectedOptionId records which pricing
// option the client picked. The freelancer is notified (push + email).
//
// No invoice/estimate is auto-created — the freelancer reviews the
// accepted proposal and can convert it to an estimate or invoice manually.

import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { sendExpoPush } from "../../../../lib/push-server";
import { sendEmail, emailLayout, escapeHtml } from "../../../../lib/email";

export async function POST(
  request: Request,
  { id }: { id: string },
): Promise<Response> {
  let body: {
    token?: string;
    decision?: "accept" | "decline";
    selectedOptionId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { token, decision, selectedOptionId } = body;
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

  const { data: prop, error: propErr } = await supabaseAdmin
    .from("proposals")
    .select(
      "id, user_id, client_id, title, sections, selected_option_id, status",
    )
    .eq("id", id)
    .eq("client_id", client.id)
    .single();
  if (propErr || !prop) {
    return Response.json(
      { error: "Proposal not found for this portal" },
      { status: 404 },
    );
  }

  if (prop.status === "accepted") {
    return Response.json({ ok: true, already: true, status: "accepted" });
  }
  if (prop.status === "declined") {
    return Response.json(
      { error: "This proposal has already been declined." },
      { status: 400 },
    );
  }
  if (prop.status === "expired") {
    return Response.json(
      { error: "This proposal has expired. Ask the freelancer for a new one." },
      { status: 400 },
    );
  }
  if (prop.status === "draft") {
    return Response.json(
      { error: "This proposal hasn't been sent yet." },
      { status: 400 },
    );
  }

  // Validate selectedOptionId on accept — must reference a real option from
  // one of the pricing sections.
  let validOptionId: string | null = null;
  if (decision === "accept") {
    const sections = Array.isArray(prop.sections) ? (prop.sections as any[]) : [];
    const allOptionIds = new Set<string>();
    for (const s of sections) {
      if (s?.type === "pricing" && Array.isArray(s.options)) {
        for (const o of s.options) {
          if (o?.id) allOptionIds.add(String(o.id));
        }
      }
    }
    if (allOptionIds.size > 0) {
      if (!selectedOptionId || !allOptionIds.has(selectedOptionId)) {
        return Response.json(
          { error: "Pick one of the pricing options before accepting." },
          { status: 400 },
        );
      }
      validOptionId = selectedOptionId;
    }
  }

  if (decision === "decline") {
    await supabaseAdmin
      .from("proposals")
      .update({
        status: "declined",
        declined_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", prop.id);

    notifyFreelancer(prop.user_id, prop.id, prop.title, client.name, "declined")
      .catch((e) => console.warn("[proposals/decide] decline notify failed", e));
    return Response.json({ ok: true, status: "declined" });
  }

  await supabaseAdmin
    .from("proposals")
    .update({
      status: "accepted",
      accepted_at: new Date().toISOString(),
      selected_option_id: validOptionId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", prop.id);

  notifyFreelancer(prop.user_id, prop.id, prop.title, client.name, "accepted")
    .catch((e) => console.warn("[proposals/decide] accept notify failed", e));

  return Response.json({ ok: true, status: "accepted" });
}

async function notifyFreelancer(
  userId: string,
  proposalId: string,
  proposalTitle: string,
  clientName: string,
  decision: "accepted" | "declined",
): Promise<void> {
  const { data: owner } = await supabaseAdmin
    .from("users")
    .select("email, expo_push_token")
    .eq("id", userId)
    .single();
  if (!owner) return;

  const verb = decision === "accepted" ? "accepted" : "declined";
  const title = `${clientName} ${verb} your proposal`;
  const bodyText =
    decision === "accepted"
      ? `"${proposalTitle}" was accepted. Review the selected option and follow up to create an estimate or invoice.`
      : `"${proposalTitle}" was declined. You can follow up with ${clientName} directly.`;

  if (owner.expo_push_token) {
    await sendExpoPush({
      to: owner.expo_push_token,
      title,
      body: bodyText,
      data: {
        kind:
          decision === "accepted" ? "proposal_accepted" : "proposal_declined",
        proposalId,
      },
    });
  }

  if (owner.email) {
    const appUrl =
      process.env.EXPO_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      "https://relay.app";
    const target = `${appUrl.replace(/\/$/, "")}/proposals/${proposalId}`;
    const html = emailLayout({
      preview: title,
      body: `
        <h2 style="margin:0 0 8px;font-size:22px;color:#1D9E75;">${escapeHtml(title)}</h2>
        <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1A1A;">${escapeHtml(bodyText)}</p>
      `,
      cta: { label: "View proposal", url: target },
    });
    await sendEmail({
      to: owner.email,
      subject: title,
      html,
      text: `${title}\n\n${bodyText}\n\n${target}`,
      userId,
      template:
        decision === "accepted" ? "proposal_accepted" : "proposal_declined",
      relatedId: proposalId,
    });
  }
}
