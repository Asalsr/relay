import React from "react";
import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
} from "@react-pdf/renderer";

// v1 note: Persian (fa) glyphs may not render correctly until we register a
// Persian-capable font. For now we render Persian invoices with English labels
// (the line item text is whatever the freelancer typed). Phase B item: register
// Noto Naskh Arabic and switch labels on fa.

export type LineItem = {
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
};

export type DocumentKind = "invoice" | "estimate";

export type InvoicePdfData = {
  kind?: DocumentKind;
  invoice: {
    invoice_number: string | null;
    line_items: LineItem[];
    subtotal: number;
    tax_rate: number;
    tax_amount: number;
    total: number;
    currency: string;
    status: string;
    due_date: string | null;
    paid_at: string | null;
    notes: string | null;
    created_at: string;
    stripe_payment_link_url: string | null;
    discount_amount?: number | null;
    discount_type?: "flat" | "percent" | null;
    discount_label?: string | null;
  };
  business: {
    name: string;
    email: string;
    logo_url: string | null;
    address: string | null;
    tax_id: string | null;
  };
  client: {
    name: string;
    email: string | null;
    company: string | null;
    address: string | null;
    tax_id: string | null;
  };
  language: "en" | "it" | "sv" | "fa";
};

type Labels = {
  invoice: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  billTo: string;
  description: string;
  qty: string;
  unitPrice: string;
  amount: string;
  subtotal: string;
  tax: string;
  total: string;
  notes: string;
  paid: string;
  due: string;
  overdue: string;
  draft: string;
  payOnline: string;
  taxId: string;
  thankYou: string;
  discount: string;
  // Estimate-specific
  estimate: string;
  estimateNumber: string;
  validUntil: string;
  accepted: string;
  declined: string;
  expired: string;
  estimateThankYou: string;
};

const LABELS: Record<string, Labels> = {
  en: {
    invoice: "INVOICE",
    invoiceNumber: "Invoice number",
    issueDate: "Issue date",
    dueDate: "Due date",
    billTo: "Bill to",
    description: "Description",
    qty: "Qty",
    unitPrice: "Unit price",
    amount: "Amount",
    subtotal: "Subtotal",
    tax: "Tax",
    total: "Total",
    notes: "Notes",
    paid: "PAID",
    due: "DUE",
    overdue: "OVERDUE",
    draft: "DRAFT",
    payOnline: "Pay online",
    taxId: "Tax ID",
    thankYou: "Thank you for your business.",
    discount: "Discount",
    estimate: "ESTIMATE",
    estimateNumber: "Estimate number",
    validUntil: "Valid until",
    accepted: "ACCEPTED",
    declined: "DECLINED",
    expired: "EXPIRED",
    estimateThankYou: "Open your portal to accept this estimate.",
  },
  it: {
    invoice: "FATTURA",
    invoiceNumber: "Numero fattura",
    issueDate: "Data emissione",
    dueDate: "Scadenza",
    billTo: "Cliente",
    description: "Descrizione",
    qty: "Q.tà",
    unitPrice: "Prezzo unit.",
    amount: "Importo",
    subtotal: "Imponibile",
    tax: "IVA",
    total: "Totale",
    notes: "Note",
    paid: "PAGATA",
    due: "DA SALDARE",
    overdue: "SCADUTA",
    draft: "BOZZA",
    payOnline: "Paga online",
    taxId: "P. IVA",
    thankYou: "Grazie per la collaborazione.",
    discount: "Sconto",
    estimate: "PREVENTIVO",
    estimateNumber: "Numero preventivo",
    validUntil: "Valido fino al",
    accepted: "ACCETTATO",
    declined: "RIFIUTATO",
    expired: "SCADUTO",
    estimateThankYou: "Apri il portale per accettare questo preventivo.",
  },
  sv: {
    invoice: "FAKTURA",
    invoiceNumber: "Fakturanummer",
    issueDate: "Fakturadatum",
    dueDate: "Förfallodatum",
    billTo: "Faktureras till",
    description: "Beskrivning",
    qty: "Antal",
    unitPrice: "À-pris",
    amount: "Belopp",
    subtotal: "Delsumma",
    tax: "Moms",
    total: "Totalt",
    notes: "Anteckningar",
    paid: "BETALD",
    due: "OBETALD",
    overdue: "FÖRFALLEN",
    draft: "UTKAST",
    payOnline: "Betala online",
    taxId: "Org.nr",
    thankYou: "Tack för förtroendet.",
    discount: "Rabatt",
    estimate: "OFFERT",
    estimateNumber: "Offertnummer",
    validUntil: "Giltigt till",
    accepted: "ACCEPTERAD",
    declined: "AVBÖJD",
    expired: "UTGÅNGEN",
    estimateThankYou: "Öppna portalen för att acceptera offerten.",
  },
  fa: {
    // Until Persian font is registered (Phase B), keep labels in English so the
    // PDF doesn't show empty boxes. The freelancer's line-item text comes through
    // as-is — most Latin glyphs render, Persian glyphs do not.
    invoice: "INVOICE",
    invoiceNumber: "Invoice number",
    issueDate: "Issue date",
    dueDate: "Due date",
    billTo: "Bill to",
    description: "Description",
    qty: "Qty",
    unitPrice: "Unit price",
    amount: "Amount",
    subtotal: "Subtotal",
    tax: "Tax",
    total: "Total",
    notes: "Notes",
    paid: "PAID",
    due: "DUE",
    overdue: "OVERDUE",
    draft: "DRAFT",
    payOnline: "Pay online",
    taxId: "Tax ID",
    thankYou: "Thank you for your business.",
    discount: "Discount",
    estimate: "ESTIMATE",
    estimateNumber: "Estimate number",
    validUntil: "Valid until",
    accepted: "ACCEPTED",
    declined: "DECLINED",
    expired: "EXPIRED",
    estimateThankYou: "Open your portal to accept this estimate.",
  },
};

function formatCurrency(amount: number, currency: string, language: string): string {
  try {
    const locale = languageToLocale(language);
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency || "EUR",
      currencyDisplay: "symbol",
    }).format(amount || 0);
  } catch {
    return `${currency} ${(amount || 0).toFixed(2)}`;
  }
}

function formatDate(iso: string | null, language: string): string {
  if (!iso) return "—";
  try {
    const locale = languageToLocale(language);
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function languageToLocale(lang: string): string {
  switch (lang) {
    case "it":
      return "it-IT";
    case "sv":
      return "sv-SE";
    case "fa":
      return "en-US"; // see note in LABELS.fa
    default:
      return "en-US";
  }
}

const PRIMARY = "#1D9E75";
const TEXT = "#1A1A1A";
const MUTED = "#6B6B68";
const BORDER = "#E5E5E2";

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 10,
    color: TEXT,
    fontFamily: "Helvetica",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 32,
  },
  headerLeft: {
    flexDirection: "column",
  },
  logo: {
    maxWidth: 120,
    maxHeight: 60,
    marginBottom: 12,
    objectFit: "contain",
  },
  businessName: {
    fontSize: 14,
    fontWeight: "bold",
    color: TEXT,
    marginBottom: 4,
  },
  businessMeta: {
    fontSize: 9,
    color: MUTED,
    lineHeight: 1.4,
  },
  headerRight: {
    alignItems: "flex-end",
  },
  invoiceTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: PRIMARY,
    marginBottom: 8,
  },
  statusBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 4,
    fontSize: 9,
    fontWeight: "bold",
    color: "white",
    textAlign: "center",
  },
  metaTable: {
    flexDirection: "row",
    marginBottom: 28,
    gap: 32,
  },
  metaBlock: {
    flexDirection: "column",
  },
  metaLabel: {
    fontSize: 8,
    color: MUTED,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  metaValue: {
    fontSize: 11,
    color: TEXT,
    marginBottom: 2,
  },
  billTo: {
    marginBottom: 24,
  },
  billToValue: {
    fontSize: 11,
    color: TEXT,
    lineHeight: 1.4,
  },
  table: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
    marginBottom: 8,
  },
  tableHeader: {
    flexDirection: "row",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    fontSize: 8,
    fontWeight: "bold",
    color: MUTED,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: BORDER,
  },
  colDescription: {
    flex: 3,
    paddingRight: 8,
  },
  colQty: {
    flex: 0.6,
    textAlign: "right",
    paddingRight: 8,
  },
  colUnit: {
    flex: 1.2,
    textAlign: "right",
    paddingRight: 8,
  },
  colAmount: {
    flex: 1.2,
    textAlign: "right",
  },
  totalsBox: {
    marginTop: 8,
    alignItems: "flex-end",
  },
  totalsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "baseline",
    paddingVertical: 3,
    width: 220,
  },
  totalsLabel: {
    color: MUTED,
    fontSize: 10,
    flex: 1,
    textAlign: "right",
    paddingRight: 12,
  },
  totalsValue: {
    fontSize: 11,
    color: TEXT,
    width: 90,
    textAlign: "right",
  },
  grandTotalRow: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  grandTotalLabel: {
    fontSize: 11,
    fontWeight: "bold",
    color: TEXT,
    flex: 1,
    textAlign: "right",
    paddingRight: 12,
  },
  grandTotalValue: {
    fontSize: 14,
    fontWeight: "bold",
    color: PRIMARY,
    width: 90,
    textAlign: "right",
  },
  notesBlock: {
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 0.5,
    borderTopColor: BORDER,
  },
  notesLabel: {
    fontSize: 8,
    color: MUTED,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  notesText: {
    fontSize: 10,
    color: TEXT,
    lineHeight: 1.5,
  },
  payBox: {
    marginTop: 18,
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: PRIMARY,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  payLabel: {
    fontSize: 11,
    color: PRIMARY,
    fontWeight: "bold",
  },
  payLink: {
    fontSize: 9,
    color: MUTED,
    maxWidth: 360,
  },
  footer: {
    position: "absolute",
    bottom: 32,
    left: 40,
    right: 40,
    textAlign: "center",
    fontSize: 8,
    color: MUTED,
  },
});

function statusColor(status: string): string {
  switch (status) {
    case "paid":
    case "accepted":
    case "converted":
      return "#1D9E75";
    case "overdue":
    case "declined":
    case "expired":
      return "#E24B4A";
    case "draft":
      return "#6B6B68";
    default:
      return "#EF9F27";
  }
}

function statusLabel(status: string, t: Labels): string {
  switch (status) {
    case "paid":
      return t.paid;
    case "overdue":
      return t.overdue;
    case "draft":
      return t.draft;
    case "accepted":
    case "converted":
      return t.accepted;
    case "declined":
      return t.declined;
    case "expired":
      return t.expired;
    default:
      return t.due;
  }
}

export function InvoiceDocument({
  kind = "invoice",
  invoice,
  business,
  client,
  language,
}: InvoicePdfData) {
  const t = LABELS[language] ?? LABELS.en;
  const items = Array.isArray(invoice.line_items) ? invoice.line_items : [];
  const isEstimate = kind === "estimate";
  const docTitle = isEstimate ? t.estimate : t.invoice;
  const numberLabel = isEstimate ? t.estimateNumber : t.invoiceNumber;
  const dateLabel = isEstimate ? t.validUntil : t.dueDate;

  return (
    <Document
      title={invoice.invoice_number ?? (isEstimate ? "Estimate" : "Invoice")}
      author={business.name}
      creator="Relay"
      producer="Relay"
    >
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            {business.logo_url ? (
              <Image src={business.logo_url} style={styles.logo} />
            ) : null}
            <Text style={styles.businessName}>{business.name}</Text>
            {business.address ? (
              <Text style={styles.businessMeta}>{business.address}</Text>
            ) : null}
            {business.tax_id ? (
              <Text style={styles.businessMeta}>
                {t.taxId}: {business.tax_id}
              </Text>
            ) : null}
            <Text style={styles.businessMeta}>{business.email}</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.invoiceTitle}>{docTitle}</Text>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: statusColor(invoice.status) },
              ]}
            >
              <Text>{statusLabel(invoice.status, t)}</Text>
            </View>
          </View>
        </View>

        {/* Meta */}
        <View style={styles.metaTable}>
          <View style={styles.metaBlock}>
            <Text style={styles.metaLabel}>{numberLabel}</Text>
            <Text style={styles.metaValue}>
              {invoice.invoice_number ?? "—"}
            </Text>
          </View>
          <View style={styles.metaBlock}>
            <Text style={styles.metaLabel}>{t.issueDate}</Text>
            <Text style={styles.metaValue}>
              {formatDate(invoice.created_at, language)}
            </Text>
          </View>
          {invoice.due_date ? (
            <View style={styles.metaBlock}>
              <Text style={styles.metaLabel}>{dateLabel}</Text>
              <Text style={styles.metaValue}>
                {formatDate(invoice.due_date, language)}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Bill to */}
        <View style={styles.billTo}>
          <Text style={styles.metaLabel}>{t.billTo}</Text>
          <Text style={styles.billToValue}>
            {client.company ? `${client.company}\n` : ""}
            {client.name}
            {client.email ? `\n${client.email}` : ""}
            {client.address ? `\n${client.address}` : ""}
            {client.tax_id ? `\n${t.taxId}: ${client.tax_id}` : ""}
          </Text>
        </View>

        {/* Line items */}
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={styles.colDescription}>{t.description}</Text>
            <Text style={styles.colQty}>{t.qty}</Text>
            <Text style={styles.colUnit}>{t.unitPrice}</Text>
            <Text style={styles.colAmount}>{t.amount}</Text>
          </View>
          {items.length === 0 ? (
            <View style={styles.tableRow}>
              <Text style={styles.colDescription}>—</Text>
              <Text style={styles.colQty}>—</Text>
              <Text style={styles.colUnit}>—</Text>
              <Text style={styles.colAmount}>—</Text>
            </View>
          ) : (
            items.map((item, i) => (
              <View key={i} style={styles.tableRow}>
                <Text style={styles.colDescription}>{item.description}</Text>
                <Text style={styles.colQty}>{item.quantity}</Text>
                <Text style={styles.colUnit}>
                  {formatCurrency(item.unit_price, invoice.currency, language)}
                </Text>
                <Text style={styles.colAmount}>
                  {formatCurrency(item.total, invoice.currency, language)}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Totals */}
        <View style={styles.totalsBox}>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>{t.subtotal}</Text>
            <Text style={styles.totalsValue}>
              {formatCurrency(invoice.subtotal, invoice.currency, language)}
            </Text>
          </View>
          {Number(invoice.discount_amount ?? 0) > 0 ? (
            <View style={styles.totalsRow}>
              <Text style={styles.totalsLabel}>
                {invoice.discount_label || t.discount}
                {invoice.discount_type === "percent"
                  ? ` (${Number(invoice.discount_amount).toFixed(0)}%)`
                  : ""}
              </Text>
              <Text style={styles.totalsValue}>
                {`-${formatCurrency(
                  invoice.discount_type === "percent"
                    ? invoice.subtotal *
                        (Number(invoice.discount_amount) / 100)
                    : Number(invoice.discount_amount),
                  invoice.currency,
                  language,
                )}`}
              </Text>
            </View>
          ) : null}
          {Number(invoice.tax_rate) > 0 ? (
            <View style={styles.totalsRow}>
              <Text style={styles.totalsLabel}>
                {t.tax} ({Number(invoice.tax_rate).toFixed(0)}%)
              </Text>
              <Text style={styles.totalsValue}>
                {formatCurrency(invoice.tax_amount, invoice.currency, language)}
              </Text>
            </View>
          ) : null}
          <View style={[styles.totalsRow, styles.grandTotalRow]}>
            <Text style={styles.grandTotalLabel}>{t.total}</Text>
            <Text style={styles.grandTotalValue}>
              {formatCurrency(invoice.total, invoice.currency, language)}
            </Text>
          </View>
        </View>

        {/* Pay online — only for invoices, not estimates */}
        {!isEstimate &&
        invoice.stripe_payment_link_url &&
        invoice.status !== "paid" ? (
          <View style={styles.payBox}>
            <Text style={styles.payLabel}>{t.payOnline}:</Text>
            <Text style={styles.payLink}>{invoice.stripe_payment_link_url}</Text>
          </View>
        ) : null}

        {/* Notes */}
        {invoice.notes ? (
          <View style={styles.notesBlock}>
            <Text style={styles.notesLabel}>{t.notes}</Text>
            <Text style={styles.notesText}>{invoice.notes}</Text>
          </View>
        ) : null}

        <Text style={styles.footer} fixed>
          {isEstimate ? t.estimateThankYou : t.thankYou}
        </Text>
      </Page>
    </Document>
  );
}
