// POST /api/invoices/[id]/remind
// Body: { userId: string }
//
// Manually send a reminder email to the client for this invoice. Appends a
// `{kind: 'manual', sent_at}` entry to reminder_log so the audit trail and
// the daily cron de-dupe correctly.

import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { sendEmail, emailLayout, escapeHtml } from "../../../../lib/email";

const SUBJECTS: Record<string, string> = {
  en: "Reminder: invoice {ref} from {business}",
  it: "Promemoria: fattura {ref} di {business}",
  sv: "Påminnelse: faktura {ref} från {business}",
  fa: "Reminder: invoice {ref} from {business}",
};

const BODIES: Record<
  string,
  { greeting: string; body: string; cta: string }
> = {
  en: {
    greeting: "Hi {client},",
    body:
      "Just a quick nudge on invoice {ref} for {amount} from {business}. You can view and pay it from your portal.",
    cta: "View invoice",
  },
  it: {
    greeting: "Ciao {client},",
    body:
      "Solo un piccolo promemoria sulla fattura {ref} di {amount} di {business}. Puoi visualizzarla e pagarla dal portale.",
    cta: "Vedi fattura",
  },
  sv: {
    greeting: "Hej {client},",
    body:
      "En liten påminnelse om faktura {ref} på {amount} från {business}. Du kan visa och betala den i portalen.",
    cta: "Visa faktura",
  },
  fa: {
    greeting: "Hi {client},",
    body:
      "Quick nudge on invoice {ref} for {amount} from {business}.",
    cta: "View invoice",
  },
};

function render(template: string, vars: Record<string, string>): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, v);
  }
  return out;
}

function localeFor(lang: string | null | undefined): string {
  switch (lang) {
    case "it":
      return "it-IT";
    case "sv":
      return "sv-SE";
    case "fa":
      return "fa-IR";
    default:
      return "en-US";
  }
}

export async function POST(
  request: Request,
  { id }: { id: string },
): Promise<Response> {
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

  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      `id, user_id, invoice_number, total, currency, status, reminder_log,
       users(email, full_name, business_name, portal_custom_domain),
       clients(name, email, language, portal_token)`,
    )
    .eq("id", id)
    .single();
  if (error || !invoice) {
    return Response.json({ error: "Invoice not found" }, { status: 404 });
  }
  if (invoice.user_id !== userId) {
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  }
  if (invoice.status === "paid" || invoice.status === "cancelled") {
    return Response.json(
      { error: `Invoice is ${invoice.status} — no reminder needed.` },
      { status: 400 },
    );
  }

  const client = (invoice as any).clients as {
    name: string;
    email: string | null;
    language: string | null;
    portal_token: string | null;
  } | null;
  if (!client?.email) {
    return Response.json(
      { error: "Client has no email on file." },
      { status: 400 },
    );
  }

  const owner = (invoice as any).users as {
    email: string | null;
    full_name: string | null;
    business_name: string | null;
    portal_custom_domain: string | null;
  } | null;
  const business =
    owner?.business_name ||
    owner?.full_name ||
    owner?.email?.split("@")[0] ||
    "Your freelancer";

  const lang = client.language ?? "en";
  const ref = invoice.invoice_number ?? "invoice";
  let amount: string;
  try {
    amount = new Intl.NumberFormat(localeFor(lang), {
      style: "currency",
      currency: (invoice.currency || "EUR").toUpperCase(),
    }).format(Number(invoice.total ?? 0));
  } catch {
    amount = `${invoice.currency} ${Number(invoice.total).toFixed(2)}`;
  }

  const appUrl =
    process.env.EXPO_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "https://relay.app";
  const portalHost = owner?.portal_custom_domain
    ? `https://${owner.portal_custom_domain
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "")}`
    : appUrl.replace(/\/$/, "");
  const portalUrl = client.portal_token
    ? `${portalHost}/portal/${client.portal_token}`
    : appUrl;

  const subject = render(SUBJECTS[lang] ?? SUBJECTS.en, { ref, business });
  const tpl = BODIES[lang] ?? BODIES.en;
  const greeting = render(tpl.greeting, { client: client.name });
  const text = render(tpl.body, {
    client: client.name,
    business,
    ref,
    amount,
  });

  const html = emailLayout({
    preview: subject,
    body: `
      <h2 style="margin:0 0 16px;font-size:20px;color:#1A1A1A;">${escapeHtml(greeting)}</h2>
      <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1A1A;">${escapeHtml(text)}</p>
    `,
    cta: { label: tpl.cta, url: portalUrl },
  });

  const result = await sendEmail({
    to: client.email,
    subject,
    html,
    text: `${greeting}\n\n${text}\n\n${tpl.cta}: ${portalUrl}`,
    userId: invoice.user_id,
    template: "reminder_manual",
    relatedId: invoice.id,
  });

  const skipped = !result.ok && result.skipped === true;
  if (!result.ok && !skipped) {
    return Response.json(
      { error: result.error || "Could not send" },
      { status: 500 },
    );
  }

  // Append to reminder_log even when email was skipped (RESEND_API_KEY missing),
  // so the freelancer-facing UI shows the attempt.
  const nextLog = [
    ...((invoice.reminder_log ?? []) as { kind: string; sent_at: string }[]),
    { kind: "manual", sent_at: new Date().toISOString() },
  ];
  await supabaseAdmin
    .from("invoices")
    .update({ reminder_log: nextLog, updated_at: new Date().toISOString() })
    .eq("id", invoice.id);

  return Response.json({
    ok: true,
    skipped,
    sentAt: nextLog[nextLog.length - 1].sent_at,
  });
}
