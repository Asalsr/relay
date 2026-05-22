// POST /api/contracts/[id]/sign
// Body: { token: string, decision: 'sign' | 'decline', name?: string, reason?: string }
//
// Token is either the contract's own share_token or the client's portal_token.
// Either is sufficient — both are unguessable UUIDs scoped to the client.
//
// On sign:
//   - Marks status=signed
//   - Stores client_signed_name (typed name), client_signed_at,
//     client_signed_ip, client_signed_user_agent
//   - Notifies the freelancer (push + email)
//
// On decline:
//   - Marks status=declined with optional reason
//   - Notifies the freelancer

import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { sendExpoPush } from "../../../../lib/push-server";
import { sendEmail, emailLayout, escapeHtml } from "../../../../lib/email";

export async function POST(
  request: Request,
  { id }: { id: string },
): Promise<Response> {
  let body: {
    token?: string;
    decision?: "sign" | "decline";
    name?: string;
    reason?: string;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { token, decision, name, reason } = body;
  if (!id || !token || !decision) {
    return Response.json(
      { error: "id, token, decision are required" },
      { status: 400 },
    );
  }
  if (decision !== "sign" && decision !== "decline") {
    return Response.json({ error: "Invalid decision" }, { status: 400 });
  }
  if (decision === "sign" && !name?.trim()) {
    return Response.json(
      { error: "Name is required to sign" },
      { status: 400 },
    );
  }

  const { data: contract, error } = await supabaseAdmin
    .from("contracts")
    .select(
      `id, user_id, client_id, title, status, share_token,
       clients(name, portal_token, email),
       users(email, full_name, business_name, expo_push_token)`,
    )
    .eq("id", id)
    .single();
  if (error || !contract) {
    return Response.json({ error: "Contract not found" }, { status: 404 });
  }

  // Authorize via either token
  const client = (contract as any).clients as {
    name: string;
    portal_token: string;
    email: string | null;
  } | null;
  const tokenOK =
    token === contract.share_token ||
    (client && token === client.portal_token);
  if (!tokenOK) {
    return Response.json({ error: "Invalid token" }, { status: 403 });
  }

  // State checks
  if (contract.status === "signed" || contract.status === "declined") {
    return Response.json(
      {
        ok: true,
        already: true,
        status: contract.status,
        message: "This contract has already been answered.",
      },
      { status: 200 },
    );
  }
  if (contract.status === "expired") {
    return Response.json(
      { error: "This contract has expired." },
      { status: 400 },
    );
  }
  if (contract.status === "draft") {
    return Response.json(
      { error: "This contract hasn't been sent yet." },
      { status: 400 },
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    null;
  const ua = request.headers.get("user-agent");

  if (decision === "decline") {
    await supabaseAdmin
      .from("contracts")
      .update({
        status: "declined",
        declined_at: new Date().toISOString(),
        declined_reason: (reason ?? "").trim() || null,
        client_signed_ip: ip,
        client_signed_user_agent: ua,
        updated_at: new Date().toISOString(),
      })
      .eq("id", contract.id);

    notifyFreelancer(contract, "declined", reason).catch((e) =>
      console.warn("[contracts/sign] decline notify failed", e),
    );
    return Response.json({ ok: true, status: "declined" });
  }

  // SIGN — assume the freelancer auto-signs (they created and sent it)
  // unless they've already filled in their own name explicitly.
  const owner = (contract as any).users as
    | {
        email: string | null;
        full_name: string | null;
        business_name: string | null;
        expo_push_token: string | null;
      }
    | null;
  const freelancerSig =
    (owner?.business_name || owner?.full_name || owner?.email || "Freelancer").trim();

  await supabaseAdmin
    .from("contracts")
    .update({
      status: "signed",
      client_signed_at: new Date().toISOString(),
      client_signed_name: name!.trim(),
      client_signed_ip: ip,
      client_signed_user_agent: ua,
      freelancer_signed_at:
        new Date().toISOString() /* always stamp; idempotent */,
      freelancer_signed_name: freelancerSig,
      updated_at: new Date().toISOString(),
    })
    .eq("id", contract.id);

  notifyFreelancer(contract, "signed").catch((e) =>
    console.warn("[contracts/sign] sign notify failed", e),
  );
  return Response.json({ ok: true, status: "signed" });
}

async function notifyFreelancer(
  contract: any,
  outcome: "signed" | "declined",
  reason?: string,
): Promise<void> {
  const owner = contract.users;
  if (!owner) return;
  const clientName = contract.clients?.name ?? "Your client";
  const title =
    outcome === "signed"
      ? `${clientName} signed: ${contract.title}`
      : `${clientName} declined: ${contract.title}`;
  const bodyText =
    outcome === "signed"
      ? `Contract signed and locked. View the signed PDF in the contract detail.`
      : `${reason ? `Reason: ${reason.slice(0, 280)}` : "No reason provided."}`;

  if (owner.expo_push_token) {
    await sendExpoPush({
      to: owner.expo_push_token,
      title,
      body: bodyText,
      data: {
        kind: outcome === "signed" ? "contract_signed" : "contract_declined",
        contractId: contract.id,
      },
    });
  }
  if (owner.email) {
    const appUrl =
      process.env.EXPO_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      "https://relay.app";
    const target = `${appUrl.replace(/\/$/, "")}/contracts/${contract.id}`;
    const html = emailLayout({
      preview: title,
      body: `
        <h2 style="margin:0 0 8px;font-size:22px;color:#1D9E75;">${escapeHtml(title)}</h2>
        <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1A1A;">${escapeHtml(bodyText)}</p>
      `,
      cta: { label: "Open contract", url: target },
    });
    await sendEmail({
      to: owner.email,
      subject: title,
      html,
      text: `${title}\n\n${bodyText}\n\n${target}`,
      userId: contract.user_id,
      template: outcome === "signed" ? "contract_signed" : "contract_declined",
      relatedId: contract.id,
    });
  }
}
