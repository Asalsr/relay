// POST /api/demo/clear
// Body: { userId: string }
//
// Deletes the user's demo client. Cascades to projects, updates, files,
// messages, invoices, and milestones via FK ON DELETE CASCADE.

import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function POST(request: Request): Promise<Response> {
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

  const { error, count } = await supabaseAdmin
    .from("clients")
    .delete({ count: "exact" })
    .eq("user_id", userId)
    .eq("is_demo", true);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
  return Response.json({ ok: true, removed: count ?? 0 });
}
