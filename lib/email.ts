// Server-only email helper using Resend's HTTP API.
// Import only from API routes (+api.ts). Never from client code.
//
// Resend: https://resend.com — free tier 100 emails/day, 3000/mo.
// Add RESEND_API_KEY to .env (server-only — NOT EXPO_PUBLIC_*).
// Add RESEND_FROM_EMAIL to .env, e.g. "Relay <hello@yourdomain.com>".

import { supabaseAdmin } from "./supabase-admin";

const RESEND_API_URL = "https://api.resend.com/emails";

type SendArgs = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  userId?: string; // for email_log audit row
  template?: string; // tag for analytics ("client_new_update", "invoice_paid", ...)
  relatedId?: string; // FK-ish reference (invoice id, update id, ...)
};

type SendResult =
  | { ok: true; id: string }
  | { ok: false; error: string; skipped?: boolean };

export async function sendEmail(args: SendArgs): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || "Relay <onboarding@resend.dev>";

  if (!apiKey) {
    console.warn(
      "[email] RESEND_API_KEY not set — skipping send to",
      args.to,
      "subject:",
      args.subject,
    );
    await logEmail(args, "queued", "RESEND_API_KEY not configured");
    return { ok: false, error: "RESEND_API_KEY not configured", skipped: true };
  }

  try {
    const res = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [args.to],
        subject: args.subject,
        html: args.html,
        text: args.text,
        reply_to: args.replyTo,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn("[email] resend http", res.status, body.slice(0, 200));
      await logEmail(args, "failed", `HTTP ${res.status}: ${body.slice(0, 200)}`);
      return { ok: false, error: `HTTP ${res.status}` };
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string };
    await logEmail(args, "sent", null, data.id);
    return { ok: true, id: data.id ?? "" };
  } catch (e: any) {
    console.warn("[email] network error", e?.message);
    await logEmail(args, "failed", e?.message ?? "network error");
    return { ok: false, error: e?.message ?? "network error" };
  }
}

async function logEmail(
  args: SendArgs,
  status: "queued" | "sent" | "failed",
  errorMsg: string | null,
  _id?: string,
): Promise<void> {
  if (!args.userId) return; // logging is best-effort; require userId to attribute
  try {
    await supabaseAdmin.from("email_log").insert({
      user_id: args.userId,
      to_email: args.to,
      subject: args.subject,
      template: args.template ?? null,
      related_id: args.relatedId ?? null,
      status,
      error_msg: errorMsg,
      sent_at: status === "sent" ? new Date().toISOString() : null,
    });
  } catch {
    // Log table may not exist yet in early environments — don't bring down sends.
  }
}

// ---------- Small composition helpers ----------

export function emailLayout({
  preview,
  body,
  cta,
  footerNote,
}: {
  preview: string;
  body: string;
  cta?: { label: string; url: string };
  footerNote?: string;
}): string {
  const buttonHtml = cta
    ? `
      <div style="text-align:center;margin:24px 0;">
        <a href="${escapeHtml(cta.url)}"
           style="display:inline-block;padding:12px 24px;background:#1D9E75;color:#ffffff;
                  text-decoration:none;border-radius:8px;font-weight:600;font-size:15px;">
          ${escapeHtml(cta.label)}
        </a>
      </div>`
    : "";

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>${escapeHtml(preview)}</title>
  </head>
  <body style="margin:0;padding:0;background:#F7F6F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1A1A1A;">
    <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preview)}</div>
    <div style="max-width:560px;margin:32px auto;padding:0 16px;">
      <div style="background:#ffffff;border-radius:16px;padding:32px;">
        ${body}
        ${buttonHtml}
        ${footerNote ? `<p style="font-size:12px;color:#9B9B97;margin-top:24px;">${escapeHtml(footerNote)}</p>` : ""}
      </div>
      <p style="text-align:center;font-size:11px;color:#9B9B97;margin-top:16px;">
        Sent via Relay · the client portal for freelancers
      </p>
    </div>
  </body>
</html>`;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
