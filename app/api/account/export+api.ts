// GET /api/account/export?userId={uuid}
//
// Returns a JSON file containing every row owned by the user across:
//   users, clients, projects, updates, files, messages, invoices,
//   subscriptions, milestones, email_log.
//
// Compatible with the GDPR right to data portability. The response is a single
// JSON document — small enough for the scales we target (sub-MB for most
// users). At larger scales, swap for a ZIP of CSVs.

import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const userId = url.searchParams.get("userId");
  if (!userId) {
    return Response.json({ error: "userId required" }, { status: 400 });
  }

  // Verify the user exists. Anyone with the userId could call this — in
  // production wrap with a signed request or a one-time download token.
  const { data: user, error: userErr } = await supabaseAdmin
    .from("users")
    .select("id, email, full_name, language, plan, business_name, business_address, business_tax_id, business_country, created_at")
    .eq("id", userId)
    .single();
  if (userErr || !user) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  const [
    clients,
    projects,
    updates,
    files,
    messages,
    invoices,
    subscriptions,
    milestones,
    emailLog,
  ] = await Promise.all([
    supabaseAdmin.from("clients").select("*").eq("user_id", userId),
    supabaseAdmin.from("projects").select("*").eq("user_id", userId),
    supabaseAdmin.from("updates").select("*").eq("user_id", userId),
    supabaseAdmin.from("files").select("*").eq("user_id", userId),
    // messages are project-scoped; pull via project_id IN (...)
    fetchByProjectIds(userId, "messages"),
    supabaseAdmin.from("invoices").select("*").eq("user_id", userId),
    supabaseAdmin.from("subscriptions").select("*").eq("user_id", userId),
    fetchByProjectIds(userId, "milestones"),
    supabaseAdmin.from("email_log").select("*").eq("user_id", userId),
  ]);

  const dump = {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    user,
    clients: clients.data ?? [],
    projects: projects.data ?? [],
    updates: updates.data ?? [],
    files: files.data ?? [],
    messages: messages,
    invoices: invoices.data ?? [],
    subscriptions: subscriptions.data ?? [],
    milestones: milestones,
    email_log: emailLog.data ?? [],
  };

  const body = JSON.stringify(dump, null, 2);
  const filename = `relay-export-${new Date().toISOString().slice(0, 10)}.json`;

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

async function fetchByProjectIds(
  userId: string,
  table: "messages" | "milestones",
): Promise<any[]> {
  const { data: projects } = await supabaseAdmin
    .from("projects")
    .select("id")
    .eq("user_id", userId);
  const ids = (projects ?? []).map((p) => p.id);
  if (ids.length === 0) return [];
  const { data } = await supabaseAdmin
    .from(table)
    .select("*")
    .in("project_id", ids);
  return data ?? [];
}
