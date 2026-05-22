import { supabaseAdmin } from "../../lib/supabase-admin";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (!token) {
    return Response.json({ error: "Missing token" }, { status: 400 });
  }

  const { data: client, error: clientErr } = await supabaseAdmin
    .from("clients")
    .select("id, name, company, email, avatar_color, language, user_id")
    .eq("portal_token", token)
    .single();

  if (clientErr || !client) {
    return Response.json({ error: "Invalid portal link" }, { status: 404 });
  }

  // Branding for the portal header. White-label removes the "Powered by Relay"
  // footer for paid tiers (starter / pro / studio). Free stays on free.
  const { data: owner } = await supabaseAdmin
    .from("users")
    .select(
      "business_name, full_name, business_logo_url, brand_color, plan",
    )
    .eq("id", client.user_id)
    .single();

  const branding = {
    business_name:
      owner?.business_name ||
      owner?.full_name ||
      null,
    logo_url: owner?.business_logo_url ?? null,
    brand_color: owner?.brand_color ?? null,
    white_label: ["starter", "pro"].includes(owner?.plan ?? "free"),
  };

  const [projectsRes, invoicesRes, estimatesRes, proposalsRes] =
    await Promise.all([
      supabaseAdmin
        .from("projects")
        .select(
          "id, title, status, description, budget, currency, start_date, end_date",
        )
        .eq("client_id", client.id)
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("invoices")
        .select(
          "id, project_id, invoice_number, total, currency, status, due_date, stripe_payment_link_url",
        )
        .eq("client_id", client.id)
        .neq("status", "draft")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("estimates")
        .select(
          "id, project_id, estimate_number, total, currency, status, valid_until, created_at",
        )
        .eq("client_id", client.id)
        .in("status", ["sent", "accepted", "declined", "expired", "converted"])
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("proposals")
        .select(
          "id, title, sections, selected_option_id, status, valid_until, accepted_at, declined_at, share_token, created_at",
        )
        .eq("client_id", client.id)
        .in("status", ["sent", "accepted", "declined", "expired"])
        .order("created_at", { ascending: false }),
    ]);

  const projects = projectsRes.data ?? [];
  const projectIds = projects.map((p) => p.id);

  const [updatesRes, filesRes, messagesRes] = projectIds.length
    ? await Promise.all([
        supabaseAdmin
          .from("updates")
          .select("id, project_id, content, type, created_at")
          .in("project_id", projectIds)
          .eq("is_client_visible", true)
          .order("created_at", { ascending: false }),
        supabaseAdmin
          .from("files")
          .select("id, project_id, update_id, name, public_url, mime_type, size_bytes, created_at")
          .in("project_id", projectIds)
          .order("created_at", { ascending: false }),
        supabaseAdmin
          .from("messages")
          .select("id, project_id, sender_type, sender_name, content, created_at")
          .in("project_id", projectIds)
          .order("created_at", { ascending: true }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const updates = (updatesRes.data ?? []) as Array<{
    id: string;
    project_id: string;
    content: string;
    type: string;
    created_at: string;
  }>;

  const allFiles = (filesRes.data ?? []) as Array<{
    id: string;
    project_id: string;
    update_id: string | null;
    name: string;
    public_url: string;
    mime_type: string | null;
    size_bytes: number | null;
    created_at: string;
  }>;

  // Only files that are either standalone (no update_id) OR attached to a
  // visible update should be exposed. Drop files whose parent update is private.
  const visibleUpdateIds = new Set(updates.map((u) => u.id));
  const visibleFiles = allFiles.filter(
    (f) => !f.update_id || visibleUpdateIds.has(f.update_id),
  );

  const messages = (messagesRes.data ?? []) as Array<{
    id: string;
    project_id: string;
    sender_type: string;
    sender_name: string | null;
    content: string;
    created_at: string;
  }>;

  const estimates = (estimatesRes.data ?? []) as Array<{
    id: string;
    project_id: string | null;
    estimate_number: string | null;
    total: number;
    currency: string;
    status: string;
    valid_until: string | null;
    created_at: string;
  }>;
  const standaloneEstimates = estimates.filter((e) => !e.project_id);

  const proposals = (proposalsRes.data ?? []) as Array<{
    id: string;
    title: string;
    sections: unknown;
    selected_option_id: string | null;
    status: string;
    valid_until: string | null;
    accepted_at: string | null;
    declined_at: string | null;
    share_token: string;
    created_at: string;
  }>;

  return Response.json({
    client,
    branding,
    standaloneEstimates,
    proposals,
    projects: projects.map((p) => ({
      ...p,
      updates: updates.filter((u) => u.project_id === p.id),
      files: visibleFiles.filter((f) => f.project_id === p.id),
      invoices: (invoicesRes.data ?? []).filter((i) => i.project_id === p.id),
      estimates: estimates.filter((e) => e.project_id === p.id),
      messages: messages.filter((m) => m.project_id === p.id),
    })),
  });
}
