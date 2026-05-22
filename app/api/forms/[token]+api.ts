// GET /api/forms/[token]
// Public — returns the form's structure (title, description, fields) plus
// the freelancer's branding so the public form page can render in their
// style. Only published forms are exposed; drafts return 404.

import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function GET(
  _request: Request,
  { token }: { token: string },
): Promise<Response> {
  if (!token) {
    return Response.json({ error: "Missing token" }, { status: 400 });
  }

  const { data: form, error } = await supabaseAdmin
    .from("forms")
    .select("id, user_id, title, description, fields, is_published")
    .eq("share_token", token)
    .single();
  if (error || !form) {
    return Response.json({ error: "Form not found" }, { status: 404 });
  }
  if (!form.is_published) {
    return Response.json(
      { error: "This form isn't accepting responses yet." },
      { status: 404 },
    );
  }

  const { data: owner } = await supabaseAdmin
    .from("users")
    .select("business_name, full_name, brand_color, plan")
    .eq("id", form.user_id)
    .single();

  return Response.json({
    title: form.title,
    description: form.description,
    fields: Array.isArray(form.fields) ? form.fields : [],
    branding: {
      business_name: owner?.business_name || owner?.full_name || null,
      brand_color: owner?.brand_color ?? null,
      white_label: ["starter", "pro"].includes(owner?.plan ?? "free"),
    },
  });
}
