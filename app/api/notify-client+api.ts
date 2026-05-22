// POST /api/notify-client
// Body: { clientId: string, kind: 'new_update' | 'new_invoice' | 'invoice_paid_receipt', refId: string }
//
// Sends a transactional email to the client. Kept best-effort — if email is
// not configured (no RESEND_API_KEY) or the client has no email, this returns
// 200 with { ok: false, reason: ... } so the calling code doesn't have to
// handle errors.

import { supabaseAdmin } from "../../lib/supabase-admin";
import { sendEmail, emailLayout, escapeHtml } from "../../lib/email";

type Kind = "new_update" | "new_invoice" | "invoice_paid_receipt";

const SUBJECTS: Record<string, Record<Kind, string>> = {
  en: {
    new_update: "{business}: a new update on your project",
    new_invoice: "{business} sent you an invoice",
    invoice_paid_receipt: "Receipt: payment confirmed",
  },
  it: {
    new_update: "{business}: nuovo aggiornamento sul tuo progetto",
    new_invoice: "{business} ti ha inviato una fattura",
    invoice_paid_receipt: "Ricevuta: pagamento confermato",
  },
  sv: {
    new_update: "{business}: ny uppdatering om ditt projekt",
    new_invoice: "{business} har skickat en faktura",
    invoice_paid_receipt: "Kvitto: betalning bekräftad",
  },
  fa: {
    new_update: "{business}: a new update on your project",
    new_invoice: "{business} sent you an invoice",
    invoice_paid_receipt: "Receipt: payment confirmed",
  },
};

const BODIES: Record<
  string,
  Record<Kind, { greeting: string; main: string; cta: string }>
> = {
  en: {
    new_update: {
      greeting: "Hi {client},",
      main: "{business} posted a new update on your project. Open the portal to read it.",
      cta: "View update",
    },
    new_invoice: {
      greeting: "Hi {client},",
      main: "{business} sent you invoice {ref} for {amount}. You can review and pay it from your portal.",
      cta: "View invoice",
    },
    invoice_paid_receipt: {
      greeting: "Hi {client},",
      main: "We've confirmed your payment of {amount} for invoice {ref}. Thank you!",
      cta: "View receipt",
    },
  },
  it: {
    new_update: {
      greeting: "Ciao {client},",
      main: "{business} ha pubblicato un nuovo aggiornamento sul tuo progetto. Apri il portale per leggerlo.",
      cta: "Vedi aggiornamento",
    },
    new_invoice: {
      greeting: "Ciao {client},",
      main: "{business} ti ha inviato la fattura {ref} per un totale di {amount}. Puoi visionarla e pagarla dal portale.",
      cta: "Vedi fattura",
    },
    invoice_paid_receipt: {
      greeting: "Ciao {client},",
      main: "Abbiamo confermato il tuo pagamento di {amount} per la fattura {ref}. Grazie!",
      cta: "Vedi ricevuta",
    },
  },
  sv: {
    new_update: {
      greeting: "Hej {client},",
      main: "{business} har lagt upp en ny uppdatering på ditt projekt. Öppna portalen för att läsa.",
      cta: "Visa uppdatering",
    },
    new_invoice: {
      greeting: "Hej {client},",
      main: "{business} har skickat fakturan {ref} på {amount}. Du kan granska och betala den i portalen.",
      cta: "Visa faktura",
    },
    invoice_paid_receipt: {
      greeting: "Hej {client},",
      main: "Vi har bekräftat din betalning på {amount} för fakturan {ref}. Tack!",
      cta: "Visa kvitto",
    },
  },
  fa: {
    new_update: {
      greeting: "Hi {client},",
      main: "{business} posted a new update on your project.",
      cta: "View update",
    },
    new_invoice: {
      greeting: "Hi {client},",
      main: "{business} sent you invoice {ref} for {amount}.",
      cta: "View invoice",
    },
    invoice_paid_receipt: {
      greeting: "Hi {client},",
      main: "Payment of {amount} for {ref} confirmed. Thank you!",
      cta: "View receipt",
    },
  },
};

export async function POST(request: Request): Promise<Response> {
  let body: { clientId?: string; kind?: Kind; refId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { clientId, kind, refId } = body;
  if (!clientId || !kind) {
    return Response.json(
      { error: "clientId and kind are required" },
      { status: 400 },
    );
  }
  if (
    kind !== "new_update" &&
    kind !== "new_invoice" &&
    kind !== "invoice_paid_receipt"
  ) {
    return Response.json({ error: "Unknown kind" }, { status: 400 });
  }

  const { data: client, error: clientErr } = await supabaseAdmin
    .from("clients")
    .select("id, name, email, language, portal_token, user_id")
    .eq("id", clientId)
    .single();

  if (clientErr || !client) {
    return Response.json({ error: "Client not found" }, { status: 404 });
  }
  if (!client.email) {
    return Response.json(
      { ok: false, reason: "client has no email" },
      { status: 200 },
    );
  }

  const { data: businessRow } = await supabaseAdmin
    .from("users")
    .select("email, full_name, business_name, portal_custom_domain")
    .eq("id", client.user_id)
    .single();

  const businessName =
    businessRow?.business_name ||
    businessRow?.full_name ||
    businessRow?.email?.split("@")[0] ||
    "Your freelancer";

  const language = (client.language as "en" | "it" | "sv" | "fa") || "en";
  const appUrl =
    process.env.EXPO_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "https://relay.app";
  const portalHost = businessRow?.portal_custom_domain
    ? `https://${businessRow.portal_custom_domain
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "")}`
    : appUrl.replace(/\/$/, "");
  const portalUrl = `${portalHost}/portal/${client.portal_token}`;

  // For invoice-related emails, fetch invoice for amount/number.
  let amountStr = "";
  let invoiceNumber = "";
  if (kind === "new_invoice" || kind === "invoice_paid_receipt") {
    if (!refId) {
      return Response.json(
        { error: "refId required for invoice emails" },
        { status: 400 },
      );
    }
    const { data: inv } = await supabaseAdmin
      .from("invoices")
      .select("invoice_number, total, currency")
      .eq("id", refId)
      .single();
    if (inv) {
      invoiceNumber = inv.invoice_number ?? "";
      try {
        amountStr = new Intl.NumberFormat(
          languageToLocale(language),
          { style: "currency", currency: inv.currency || "EUR" },
        ).format(Number(inv.total));
      } catch {
        amountStr = `${inv.currency} ${Number(inv.total).toFixed(2)}`;
      }
    }
  }

  const subjectTpl = SUBJECTS[language]?.[kind] ?? SUBJECTS.en[kind];
  const bodyTpl = BODIES[language]?.[kind] ?? BODIES.en[kind];

  const subject = subjectTpl.replace("{business}", businessName);

  const greeting = bodyTpl.greeting.replace("{client}", client.name);
  const main = bodyTpl.main
    .replace("{business}", businessName)
    .replace("{ref}", invoiceNumber || "—")
    .replace("{amount}", amountStr || "—");

  const html = emailLayout({
    preview: subject,
    body: `
      <h2 style="margin:0 0 16px;font-size:20px;color:#1A1A1A;">${escapeHtml(greeting)}</h2>
      <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1A1A;">${escapeHtml(main)}</p>
    `,
    cta: { label: bodyTpl.cta, url: portalUrl },
    footerNote: "You're receiving this because your freelancer added you in Relay.",
  });

  const result = await sendEmail({
    to: client.email,
    subject,
    html,
    text: `${greeting}\n\n${main}\n\n${bodyTpl.cta}: ${portalUrl}`,
    userId: client.user_id,
    template: kind,
    relatedId: refId,
  });

  return Response.json(result, { status: result.ok ? 200 : 200 });
}

function languageToLocale(lang: string): string {
  switch (lang) {
    case "it":
      return "it-IT";
    case "sv":
      return "sv-SE";
    case "fa":
      return "en-US";
    default:
      return "en-US";
  }
}
