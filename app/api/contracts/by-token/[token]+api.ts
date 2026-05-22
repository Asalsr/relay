// GET /api/contracts/by-token/[token]
// Used by the public signing page to fetch a contract without an auth session.
// Returns a stripped-down view — no IPs, no freelancer email beyond what's
// needed for the header line.

import { supabaseAdmin } from "../../../../lib/supabase-admin";

export async function GET(
  _request: Request,
  { token }: { token: string },
): Promise<Response> {
  if (!token) {
    return Response.json({ error: "Token required" }, { status: 400 });
  }

  const { data: contract, error } = await supabaseAdmin
    .from("contracts")
    .select(
      `id, title, body_markdown, status, share_token, expires_at,
       freelancer_signed_name, client_signed_name, client_signed_at,
       declined_at, declined_reason, created_at,
       users(business_name, full_name, email),
       clients(name)`,
    )
    .eq("share_token", token)
    .maybeSingle();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
  if (!contract) {
    return Response.json({ error: "Contract not found" }, { status: 404 });
  }

  // Auto-expire on access if past expires_at
  if (
    contract.status === "sent" &&
    contract.expires_at &&
    new Date(contract.expires_at) < new Date()
  ) {
    await supabaseAdmin
      .from("contracts")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("id", contract.id);
    contract.status = "expired";
  }

  return Response.json(contract);
}
