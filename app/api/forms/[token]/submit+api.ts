// POST /api/forms/[token]/submit
// Public — validates the submission against the form's fields, optionally
// auto-creates a client when the contact section has at least an email,
// stores the response, and notifies the freelancer.

import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { sendExpoPush } from "../../../../lib/push-server";
import { sendEmail, emailLayout, escapeHtml } from "../../../../lib/email";

type FieldType =
  | "short_text"
  | "long_text"
  | "email"
  | "phone"
  | "date"
  | "select"
  | "checkbox";

type Field = {
  id: string;
  type: FieldType;
  label: string;
  required: boolean;
  kind?: "contact_name" | "contact_email" | "contact_company";
  options?: string[];
};

export async function POST(
  request: Request,
  { token }: { token: string },
): Promise<Response> {
  if (!token) {
    return Response.json({ error: "Missing token" }, { status: 400 });
  }

  let body: { values?: Record<string, unknown> };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const values = body?.values ?? {};
  if (typeof values !== "object" || values === null) {
    return Response.json({ error: "values must be an object" }, { status: 400 });
  }

  const { data: form, error } = await supabaseAdmin
    .from("forms")
    .select("id, user_id, title, fields, is_published")
    .eq("share_token", token)
    .single();
  if (error || !form) {
    return Response.json({ error: "Form not found" }, { status: 404 });
  }
  if (!form.is_published) {
    return Response.json(
      { error: "This form isn't accepting responses yet." },
      { status: 400 },
    );
  }

  const fields: Field[] = Array.isArray(form.fields)
    ? (form.fields as Field[])
    : [];

  // Validate required fields. Drop unknown keys.
  const cleaned: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = (values as Record<string, unknown>)[f.id];
    if (f.required) {
      const empty =
        raw === undefined ||
        raw === null ||
        (typeof raw === "string" && raw.trim() === "") ||
        (f.type === "checkbox" && !raw);
      if (empty) {
        return Response.json(
          { error: `Required field missing: ${f.label || f.id}` },
          { status: 400 },
        );
      }
    }
    if (raw !== undefined) cleaned[f.id] = raw;
  }

  // Extract contact info from kinded fields.
  const contact: {
    name: string | null;
    email: string | null;
    company: string | null;
  } = { name: null, email: null, company: null };
  for (const f of fields) {
    const raw = cleaned[f.id];
    if (typeof raw !== "string") continue;
    if (f.kind === "contact_name") contact.name = raw.trim() || null;
    if (f.kind === "contact_email") contact.email = raw.trim() || null;
    if (f.kind === "contact_company") contact.company = raw.trim() || null;
  }

  if (contact.email && !/^\S+@\S+\.\S+$/.test(contact.email)) {
    return Response.json(
      { error: "The email field looks invalid." },
      { status: 400 },
    );
  }

  // Auto-create or reuse a client when we have at least an email.
  let clientId: string | null = null;
  if (contact.email) {
    const { data: existing } = await supabaseAdmin
      .from("clients")
      .select("id")
      .eq("user_id", form.user_id)
      .eq("email", contact.email)
      .maybeSingle();
    if (existing?.id) {
      clientId = existing.id;
    } else {
      const { data: created, error: createErr } = await supabaseAdmin
        .from("clients")
        .insert({
          user_id: form.user_id,
          name: contact.name || contact.email,
          email: contact.email,
          company: contact.company,
        })
        .select("id")
        .single();
      if (createErr) {
        console.warn(
          "[forms/submit] client auto-create failed",
          createErr.message,
        );
      }
      clientId = created?.id ?? null;
    }
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    null;

  const { error: insertErr } = await supabaseAdmin
    .from("form_responses")
    .insert({
      form_id: form.id,
      client_id: clientId,
      contact,
      responses: cleaned,
      submitter_ip: ip,
    });
  if (insertErr) {
    return Response.json(
      { error: `Could not save response: ${insertErr.message}` },
      { status: 500 },
    );
  }

  notifyFreelancer(form.user_id, form.id, form.title, contact).catch((e) =>
    console.warn("[forms/submit] notify failed", e),
  );

  return Response.json({ ok: true });
}

async function notifyFreelancer(
  userId: string,
  formId: string,
  formTitle: string,
  contact: {
    name: string | null;
    email: string | null;
    company: string | null;
  },
): Promise<void> {
  const { data: owner } = await supabaseAdmin
    .from("users")
    .select("email, expo_push_token")
    .eq("id", userId)
    .single();
  if (!owner) return;

  const who = contact.name || contact.email || "Someone";
  const title = `${who} filled out "${formTitle}"`;
  const text = contact.email
    ? `New intake from ${who} (${contact.email}). They've been added as a client — you can reach out from the Clients tab.`
    : `New intake from ${who}. Open the form's responses to see what they wrote.`;

  if (owner.expo_push_token) {
    await sendExpoPush({
      to: owner.expo_push_token,
      title,
      body: text,
      data: { kind: "form_response", formId },
    });
  }

  if (owner.email) {
    const appUrl =
      process.env.EXPO_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      "https://relay.app";
    const target = `${appUrl.replace(/\/$/, "")}/forms/${formId}/responses`;
    const html = emailLayout({
      preview: title,
      body: `
        <h2 style="margin:0 0 8px;font-size:22px;color:#1D9E75;">${escapeHtml(title)}</h2>
        <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1A1A;">${escapeHtml(text)}</p>
      `,
      cta: { label: "View response", url: target },
    });
    await sendEmail({
      to: owner.email,
      subject: title,
      html,
      text: `${title}\n\n${text}\n\n${target}`,
      userId,
      template: "form_response",
      relatedId: formId,
    });
  }
}
