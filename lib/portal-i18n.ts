// Inline translations for the public client portal.
// The freelancer-facing app uses react-i18next + lib/i18n. The portal is
// rendered for clients in *their* language, which is independent of the
// freelancer's UI language, so we ship a tiny stand-alone translation table.

export type PortalLang = "en" | "it" | "sv" | "fa";

export type PortalLabels = {
  greetingHi: string;        // "Hi, {name}"
  greetingSub: string;       // "Here's the latest from your projects."
  noProjects: string;
  status: {
    active: string;
    paused: string;
    completed: string;
    archived: string;
  };
  invoiceStatus: {
    draft: string;
    sent: string;
    paid: string;
    overdue: string;
    cancelled: string;
  };
  sections: {
    updates: string;
    files: string;
    invoices: string;
    messages: string;
  };
  noUpdates: string;
  noMessages: string;
  due: string;            // "due {date}"
  payNow: string;
  pdf: string;
  sendMessage: string;
  poweredBy: string;
  download: string;
  you: string;
};

const en: PortalLabels = {
  greetingHi: "Hi, {name}",
  greetingSub: "Here's the latest from your projects.",
  noProjects: "No projects yet.",
  status: {
    active: "Active",
    paused: "Paused",
    completed: "Completed",
    archived: "Archived",
  },
  invoiceStatus: {
    draft: "Draft",
    sent: "Sent",
    paid: "Paid",
    overdue: "Overdue",
    cancelled: "Cancelled",
  },
  sections: {
    updates: "Updates",
    files: "Files",
    invoices: "Invoices",
    messages: "Messages",
  },
  noUpdates: "No updates yet.",
  noMessages: "No messages yet.",
  due: "due {date}",
  payNow: "Pay now",
  pdf: "PDF",
  sendMessage: "Send a message",
  poweredBy: "Powered by Relay",
  download: "Download",
  you: "You",
};

const it: PortalLabels = {
  greetingHi: "Ciao, {name}",
  greetingSub: "Ecco le ultime novità sui tuoi progetti.",
  noProjects: "Ancora nessun progetto.",
  status: {
    active: "Attivo",
    paused: "In pausa",
    completed: "Completato",
    archived: "Archiviato",
  },
  invoiceStatus: {
    draft: "Bozza",
    sent: "Inviata",
    paid: "Pagata",
    overdue: "Scaduta",
    cancelled: "Annullata",
  },
  sections: {
    updates: "Aggiornamenti",
    files: "File",
    invoices: "Fatture",
    messages: "Messaggi",
  },
  noUpdates: "Ancora nessun aggiornamento.",
  noMessages: "Ancora nessun messaggio.",
  due: "scadenza {date}",
  payNow: "Paga ora",
  pdf: "PDF",
  sendMessage: "Invia un messaggio",
  poweredBy: "Realizzato con Relay",
  download: "Scarica",
  you: "Tu",
};

const sv: PortalLabels = {
  greetingHi: "Hej, {name}",
  greetingSub: "Här är det senaste från dina projekt.",
  noProjects: "Inga projekt än.",
  status: {
    active: "Aktivt",
    paused: "Pausat",
    completed: "Avslutat",
    archived: "Arkiverat",
  },
  invoiceStatus: {
    draft: "Utkast",
    sent: "Skickad",
    paid: "Betald",
    overdue: "Förfallen",
    cancelled: "Avbruten",
  },
  sections: {
    updates: "Uppdateringar",
    files: "Filer",
    invoices: "Fakturor",
    messages: "Meddelanden",
  },
  noUpdates: "Inga uppdateringar än.",
  noMessages: "Inga meddelanden än.",
  due: "förfaller {date}",
  payNow: "Betala nu",
  pdf: "PDF",
  sendMessage: "Skicka ett meddelande",
  poweredBy: "Drivs av Relay",
  download: "Ladda ner",
  you: "Du",
};

const fa: PortalLabels = {
  greetingHi: "سلام، {name}",
  greetingSub: "آخرین وضعیت پروژه‌های شما.",
  noProjects: "هنوز پروژه‌ای ثبت نشده است.",
  status: {
    active: "فعال",
    paused: "متوقف",
    completed: "تکمیل‌شده",
    archived: "آرشیو",
  },
  invoiceStatus: {
    draft: "پیش‌نویس",
    sent: "ارسال‌شده",
    paid: "پرداخت‌شده",
    overdue: "گذشته",
    cancelled: "لغوشده",
  },
  sections: {
    updates: "به‌روزرسانی‌ها",
    files: "فایل‌ها",
    invoices: "فاکتورها",
    messages: "پیام‌ها",
  },
  noUpdates: "هنوز به‌روزرسانی ندارید.",
  noMessages: "هنوز پیامی ندارید.",
  due: "سررسید {date}",
  payNow: "اکنون پرداخت کنید",
  pdf: "PDF",
  sendMessage: "ارسال پیام",
  poweredBy: "ساخته‌شده با Relay",
  download: "دانلود",
  you: "شما",
};

const TABLE: Record<PortalLang, PortalLabels> = { en, it, sv, fa };

export function portalLabels(lang: string | null | undefined): PortalLabels {
  const key = (lang ?? "en") as PortalLang;
  return TABLE[key] ?? TABLE.en;
}

export function isRTL(lang: string | null | undefined): boolean {
  return lang === "fa";
}

export function portalLocale(lang: string | null | undefined): string {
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
