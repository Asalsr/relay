import { useCallback, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  Platform,
} from "react-native";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  Send,
  CheckCircle2,
  Copy,
  ExternalLink,
  Trash2,
  User,
  Mail,
  Calendar,
  Pencil,
  Download,
  Bell,
} from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { apiUrl } from "../../../lib/api";
import { copyToClipboard } from "../../../lib/clipboard";

type Invoice = {
  id: string;
  invoice_number: string | null;
  line_items: Array<{
    description: string;
    quantity: number;
    unit_price: number;
  }>;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  currency: string;
  status: "draft" | "sent" | "paid" | "overdue" | "cancelled";
  due_date: string | null;
  notes: string | null;
  paid_at: string | null;
  stripe_payment_link_url: string | null;
  reminder_log: { kind: string; sent_at: string }[] | null;
  discount_amount: number | null;
  discount_type: "flat" | "percent" | null;
  discount_label: string | null;
  late_fee_amount: number | null;
  late_fee_type: "flat" | "percent" | null;
  late_fee_applied_at: string | null;
  deposit_amount: number | null;
  deposit_type: "flat" | "percent" | null;
  deposit_link_url: string | null;
  deposit_paid_at: string | null;
  client_id: string;
  project_id: string | null;
  clients: { id: string; name: string; email: string | null; company: string | null; avatar_color: string | null } | null;
  projects: { id: string; title: string } | null;
};

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from("invoices")
      .select(
        "id, invoice_number, line_items, subtotal, tax_rate, tax_amount, total, currency, status, due_date, notes, paid_at, stripe_payment_link_url, reminder_log, discount_amount, discount_type, discount_label, late_fee_amount, late_fee_type, late_fee_applied_at, deposit_amount, deposit_type, deposit_link_url, deposit_paid_at, client_id, project_id, clients(id, name, email, company, avatar_color), projects(id, title)",
      )
      .eq("id", id)
      .single();
    if (error) console.error("[InvoiceDetail] load failed", error);
    setInvoice((data as unknown as Invoice) ?? null);
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function handleSend() {
    if (!invoice) return;
    setSending(true);
    try {
      const res = await fetch(
        apiUrl(`/api/invoices/${invoice.id}/payment-link`),
        { method: "POST" },
      );
      const body = await res.json();
      if (!res.ok) {
        // Special-case the "Stripe not connected" / "onboarding incomplete"
        // errors so the user gets a clear next step instead of a wall of text.
        if (
          body?.code === "stripe_not_connected" ||
          body?.code === "stripe_charges_disabled"
        ) {
          setSending(false);
          promptStripeSetup(body.code);
          return;
        }
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      crossAlert(
        body.reused ? "Existing link" : "Payment link created",
        "The invoice is marked as sent. Tap 'Copy link' to share it with your client, or open it to preview.",
      );
      await load();
    } catch (e: any) {
      crossAlert("Could not create link", e?.message ?? "Unknown error");
    } finally {
      setSending(false);
    }
  }

  function promptStripeSetup(code: string) {
    const title =
      code === "stripe_charges_disabled"
        ? "Finish Stripe onboarding"
        : "Connect Stripe first";
    const message =
      code === "stripe_charges_disabled"
        ? "Your Stripe account is connected but hasn't finished onboarding. Open Settings to complete the remaining steps so you can accept payments."
        : "You need to connect a Stripe account before you can send invoices. Open Settings to set it up — it takes about 3 minutes.";
    const goToSettings = () => router.push("/(app)/settings");

    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (window.confirm(`${title}\n\n${message}\n\nOpen Settings now?`)) {
        goToSettings();
      }
    } else {
      Alert.alert(title, message, [
        { text: "Not now", style: "cancel" },
        { text: "Open Settings", onPress: goToSettings },
      ]);
    }
  }

  function crossAlert(title: string, message: string) {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  }

  async function handleMarkPaid() {
    if (!invoice) return;
    const confirmed = webConfirm(`Mark ${invoice.invoice_number ?? "this invoice"} as paid?`);
    if (!confirmed) return;
    const { error } = await supabase
      .from("invoices")
      .update({ status: "paid", paid_at: new Date().toISOString() })
      .eq("id", invoice.id);
    if (error) {
      Alert.alert("Could not mark paid", error.message);
      return;
    }
    await load();
  }

  async function handleDelete() {
    if (!invoice) return;
    const confirmed = webConfirm(
      `Delete ${invoice.invoice_number ?? "this invoice"}? This cannot be undone.`,
    );
    if (!confirmed) return;
    const { error } = await supabase.from("invoices").delete().eq("id", invoice.id);
    if (error) {
      Alert.alert("Could not delete", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/invoices");
  }

  async function handleCopyLink() {
    if (!invoice) return;
    const activeUrl =
      invoice.deposit_link_url && !invoice.deposit_paid_at
        ? invoice.deposit_link_url
        : invoice.stripe_payment_link_url;
    if (!activeUrl) return;
    const ok = await copyToClipboard(activeUrl);
    if (ok) {
      Alert.alert("Copied", "Payment link copied to clipboard.");
    } else {
      Alert.alert("Payment link", activeUrl);
    }
  }

  async function handleDownloadPdf() {
    if (!invoice) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert("Not signed in", "Please sign in again.");
      return;
    }
    const url = apiUrl(
      `/api/invoices/${invoice.id}/pdf?userId=${encodeURIComponent(user.id)}`,
    );
    Linking.openURL(url).catch(() =>
      Alert.alert("Could not open PDF", "Please try again."),
    );
  }

  async function handleApplyLateFee() {
    if (!invoice) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const confirmed = webConfirm(
      "Apply the late fee? This adds a line item and recalculates the total. Any existing payment link becomes outdated and needs to be regenerated.",
    );
    if (!confirmed) return;
    try {
      const res = await fetch(
        apiUrl(`/api/invoices/${invoice.id}/apply-late-fee`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: user.id }),
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        crossAlert("Could not apply late fee", body?.error ?? "Unknown error");
        return;
      }
      crossAlert(
        "Late fee applied",
        "The invoice has been updated. Tap 'Send invoice' to create a new payment link with the updated total.",
      );
      await load();
    } catch (e: any) {
      crossAlert("Could not apply late fee", e?.message ?? "Network error");
    }
  }

  async function handleSendReminder() {
    if (!invoice) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert("Not signed in", "Please sign in again.");
      return;
    }
    try {
      const res = await fetch(
        apiUrl(`/api/invoices/${invoice.id}/remind`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: user.id }),
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        crossAlert("Could not send reminder", body?.error ?? "Unknown error");
        return;
      }
      if (body.skipped) {
        crossAlert(
          "Reminder logged (email not configured)",
          "Set RESEND_API_KEY to actually send reminders. The reminder was added to the audit log so you remember you tried.",
        );
      } else {
        crossAlert("Reminder sent", "Your client just got a friendly nudge.");
      }
      await load();
    } catch (e: any) {
      crossAlert("Could not send reminder", e?.message ?? "Network error");
    }
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (!invoice) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-500 text-center">
          Invoice not found.
        </Text>
      </View>
    );
  }

  const symbol = currencySymbol(invoice.currency);
  const overdue =
    invoice.status === "sent" &&
    invoice.due_date &&
    new Date(invoice.due_date) < new Date();
  const displayStatus = overdue ? "overdue" : invoice.status;

  return (
    <>
      <Stack.Screen
        options={{ title: invoice.invoice_number ?? "Invoice" }}
      />
      <ScrollView
        className="flex-1 bg-surface"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor="#1D9E75"
          />
        }
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        <View className="bg-white px-5 pt-6 pb-5 border-b border-gray-100">
          <View className="flex-row items-start justify-between">
            <View className="flex-1">
              <Text className="text-2xl font-semibold text-gray-900">
                {symbol}
                {Number(invoice.total).toFixed(2)}
              </Text>
              <Text className="text-sm text-gray-500 mt-1">
                {invoice.invoice_number ?? "Draft invoice"}
              </Text>
            </View>
            <StatusBadge status={displayStatus} />
          </View>
        </View>

        <SectionTitle>Bill to</SectionTitle>
        <View className="mx-4 bg-white rounded-2xl overflow-hidden mb-6">
          {invoice.clients ? (
            <TouchableOpacity
              onPress={() =>
                router.push(`/(app)/clients/${invoice.client_id}`)
              }
              className="px-4 py-3 flex-row items-center"
            >
              <View
                className="w-10 h-10 rounded-full items-center justify-center mr-3"
                style={{ backgroundColor: invoice.clients.avatar_color ?? "#1D9E75" }}
              >
                <Text className="text-white font-semibold">
                  {invoice.clients.name.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View className="flex-1">
                <Text className="text-base text-gray-900">
                  {invoice.clients.name}
                </Text>
                {invoice.clients.company && (
                  <Text className="text-xs text-gray-500 mt-0.5">
                    {invoice.clients.company}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
          ) : (
            <Text className="px-4 py-4 text-sm text-gray-400">No client.</Text>
          )}
          {invoice.clients?.email && (
            <Row
              icon={<Mail size={16} color="#1D9E75" />}
              value={invoice.clients.email}
            />
          )}
          {invoice.projects && (
            <Row
              icon={<User size={16} color="#1D9E75" />}
              value={`Project: ${invoice.projects.title}`}
              onPress={() =>
                router.push(`/(app)/projects/${invoice.project_id}`)
              }
            />
          )}
          {invoice.due_date && (
            <Row
              icon={<Calendar size={16} color="#1D9E75" />}
              value={`Due ${invoice.due_date}`}
            />
          )}
        </View>

        <SectionTitle>Items</SectionTitle>
        <View className="mx-4 bg-white rounded-2xl px-4 py-3 mb-3">
          {invoice.line_items.map((li, i) => {
            const lineTotal = li.quantity * li.unit_price;
            return (
              <View
                key={i}
                className={`py-2 ${i < invoice.line_items.length - 1 ? "border-b border-gray-100" : ""}`}
              >
                <View className="flex-row items-start justify-between">
                  <Text
                    className="flex-1 text-sm text-gray-800"
                    numberOfLines={3}
                  >
                    {li.description}
                  </Text>
                  <Text className="text-sm text-gray-900 ml-2">
                    {symbol}
                    {lineTotal.toFixed(2)}
                  </Text>
                </View>
                <Text className="text-xs text-gray-400 mt-0.5">
                  {li.quantity} × {symbol}
                  {Number(li.unit_price).toFixed(2)}
                </Text>
              </View>
            );
          })}
        </View>

        <View className="mx-4 bg-white rounded-2xl p-4 mb-6">
          <SummaryRow
            label="Subtotal"
            value={`${symbol}${Number(invoice.subtotal).toFixed(2)}`}
          />
          {Number(invoice.discount_amount ?? 0) > 0 && (
            <SummaryRow
              label={
                invoice.discount_label ||
                `Discount${
                  invoice.discount_type === "percent"
                    ? ` (${Number(invoice.discount_amount).toFixed(0)}%)`
                    : ""
                }`
              }
              value={`−${symbol}${(invoice.discount_type === "percent"
                ? Number(invoice.subtotal) *
                  (Number(invoice.discount_amount) / 100)
                : Number(invoice.discount_amount)
              ).toFixed(2)}`}
            />
          )}
          {Number(invoice.tax_amount) > 0 && (
            <SummaryRow
              label={`Tax (${Number(invoice.tax_rate)}%)`}
              value={`${symbol}${Number(invoice.tax_amount).toFixed(2)}`}
            />
          )}
          <View className="h-px bg-gray-100 my-2" />
          <SummaryRow
            label="Total"
            value={`${symbol}${Number(invoice.total).toFixed(2)}`}
            bold
          />
        </View>

        {invoice.notes && (
          <>
            <SectionTitle>Notes</SectionTitle>
            <View className="mx-4 bg-white rounded-2xl px-4 py-3 mb-6">
              <Text className="text-sm text-gray-700">{invoice.notes}</Text>
            </View>
          </>
        )}

        {(() => {
          const activeUrl =
            invoice.deposit_link_url && !invoice.deposit_paid_at
              ? invoice.deposit_link_url
              : invoice.stripe_payment_link_url;
          if (!activeUrl) return null;
          const isDepositPhase = Boolean(
            invoice.deposit_link_url && !invoice.deposit_paid_at,
          );
          return (
          <>
            <SectionTitle>
              {isDepositPhase ? "Deposit payment link" : "Payment link"}
            </SectionTitle>
            <View className="mx-4 bg-white rounded-2xl px-4 py-3 mb-6">
              <Text
                className="text-sm text-primary mb-3"
                numberOfLines={1}
              >
                {activeUrl}
              </Text>
              <View className="flex-row gap-2">
                <TouchableOpacity
                  onPress={handleCopyLink}
                  className="flex-1 bg-primary rounded-xl py-2.5 flex-row items-center justify-center"
                >
                  <Copy size={14} color="white" />
                  <Text className="text-white text-sm font-medium ml-1.5">
                    Copy link
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => Linking.openURL(activeUrl)}
                  className="flex-1 border border-primary rounded-xl py-2.5 flex-row items-center justify-center"
                >
                  <ExternalLink size={14} color="#1D9E75" />
                  <Text className="text-primary text-sm font-medium ml-1.5">
                    Open
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </>
          );
        })()}

        {Number(invoice.deposit_amount ?? 0) > 0 && (
          <View className="mx-4 mb-3 bg-white rounded-2xl overflow-hidden">
            <View className="px-4 py-3">
              <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                Deposit
              </Text>
              {invoice.deposit_paid_at ? (
                <>
                  <View className="flex-row items-center">
                    <CheckCircle2 size={16} color="#1D9E75" />
                    <Text className="ml-2 text-sm text-gray-900">
                      Deposit paid {formatRelativeReminder({ kind: "deposit", sent_at: invoice.deposit_paid_at })}
                    </Text>
                  </View>
                  <Text className="text-xs text-gray-500 mt-1">
                    Balance {symbol}
                    {balanceFromDeposit(invoice).toFixed(2)} still due.
                  </Text>
                </>
              ) : invoice.deposit_link_url ? (
                <>
                  <Text className="text-sm text-gray-700">
                    Deposit {symbol}
                    {depositValue(invoice).toFixed(2)} · awaiting payment
                  </Text>
                  <Text className="text-xs text-gray-500 mt-1">
                    Share the link below — the balance link will be created
                    automatically after the deposit clears.
                  </Text>
                </>
              ) : (
                <Text className="text-sm text-gray-700">
                  Deposit {symbol}
                  {depositValue(invoice).toFixed(2)} configured · send the
                  invoice to generate the deposit payment link.
                </Text>
              )}
            </View>
          </View>
        )}

        {(invoice.status === "sent" || invoice.status === "overdue") && (
          <View className="mx-4 mb-3 bg-white rounded-2xl overflow-hidden">
            <TouchableOpacity
              onPress={handleSendReminder}
              className="px-4 py-4 flex-row items-center"
            >
              <Bell size={18} color="#1D9E75" />
              <View className="ml-3 flex-1">
                <Text className="text-base text-gray-900 font-semibold">
                  Send a reminder
                </Text>
                <Text className="text-xs text-gray-500 mt-0.5">
                  {(invoice.reminder_log ?? []).length === 0
                    ? "No reminders sent yet."
                    : `Last reminder ${formatRelativeReminder(
                        (invoice.reminder_log ?? [])[
                          (invoice.reminder_log ?? []).length - 1
                        ],
                      )}.`}
                </Text>
              </View>
              <ExternalLink size={14} color="#9B9B97" />
            </TouchableOpacity>
          </View>
        )}

        {invoice.status === "overdue" &&
          Number(invoice.late_fee_amount ?? 0) > 0 &&
          !invoice.late_fee_applied_at && (
            <View className="mx-4 mb-3 bg-amber-50 border border-amber-200 rounded-2xl overflow-hidden">
              <TouchableOpacity
                onPress={handleApplyLateFee}
                className="px-4 py-4 flex-row items-center"
              >
                <View className="ml-0 flex-1">
                  <Text className="text-base text-amber-900 font-semibold">
                    Apply late fee
                    {invoice.late_fee_type === "percent"
                      ? ` (${Number(invoice.late_fee_amount).toFixed(0)}%)`
                      : ` (${currencySymbol(invoice.currency)}${Number(invoice.late_fee_amount).toFixed(2)})`}
                  </Text>
                  <Text className="text-xs text-amber-900/80 mt-0.5">
                    Adds a line item and updates the total. You'll need to
                    create a new payment link after this.
                  </Text>
                </View>
                <ExternalLink size={14} color="#B45309" />
              </TouchableOpacity>
            </View>
          )}

        {invoice.late_fee_applied_at && !invoice.stripe_payment_link_url && (
          <View className="mx-4 mb-3 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3">
            <Text className="text-sm text-amber-900 font-medium">
              Late fee applied
            </Text>
            <Text className="text-xs text-amber-900/80 mt-1">
              The previous payment link no longer matches the new total. Tap
              "Send invoice" below to create a fresh link.
            </Text>
          </View>
        )}

        <TouchableOpacity
          onPress={handleDownloadPdf}
          className="mx-4 mb-3 rounded-2xl bg-white border border-gray-200 py-4 flex-row items-center justify-center"
        >
          <Download size={18} color="#1A1A1A" />
          <Text className="ml-2 text-base text-gray-900 font-semibold">
            Download PDF
          </Text>
        </TouchableOpacity>

        {invoice.status === "draft" && (
          <>
            <TouchableOpacity
              onPress={() =>
                router.push(`/(app)/invoices/new?id=${invoice.id}`)
              }
              className="mx-4 mb-2 rounded-2xl bg-white border border-primary py-4 flex-row items-center justify-center"
            >
              <Pencil size={18} color="#1D9E75" />
              <Text className="ml-2 text-base text-primary font-semibold">
                Edit draft
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSend}
              disabled={sending}
              className={`mx-4 mb-3 rounded-2xl py-4 flex-row items-center justify-center ${
                sending ? "bg-primary/60" : "bg-primary"
              }`}
            >
              {sending ? (
                <ActivityIndicator color="white" />
              ) : (
                <>
                  <Send size={18} color="white" />
                  <Text className="ml-2 text-base text-white font-semibold">
                    Send invoice
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </>
        )}

        {invoice.status === "overdue" &&
          !invoice.stripe_payment_link_url &&
          invoice.late_fee_applied_at && (
            <TouchableOpacity
              onPress={handleSend}
              disabled={sending}
              className={`mx-4 mb-3 rounded-2xl py-4 flex-row items-center justify-center ${
                sending ? "bg-primary/60" : "bg-primary"
              }`}
            >
              {sending ? (
                <ActivityIndicator color="white" />
              ) : (
                <>
                  <Send size={18} color="white" />
                  <Text className="ml-2 text-base text-white font-semibold">
                    Create new payment link
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}

        {invoice.deposit_paid_at &&
          !invoice.stripe_payment_link_url &&
          invoice.status !== "paid" && (
            <TouchableOpacity
              onPress={handleSend}
              disabled={sending}
              className={`mx-4 mb-3 rounded-2xl py-4 flex-row items-center justify-center ${
                sending ? "bg-primary/60" : "bg-primary"
              }`}
            >
              {sending ? (
                <ActivityIndicator color="white" />
              ) : (
                <>
                  <Send size={18} color="white" />
                  <Text className="ml-2 text-base text-white font-semibold">
                    Create balance payment link
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}

        {(invoice.status === "sent" || invoice.status === "overdue") && (
          <TouchableOpacity
            onPress={handleMarkPaid}
            className="mx-4 mb-3 rounded-2xl bg-white border border-primary py-4 flex-row items-center justify-center"
          >
            <CheckCircle2 size={18} color="#1D9E75" />
            <Text className="ml-2 text-base text-primary font-semibold">
              Mark as paid
            </Text>
          </TouchableOpacity>
        )}

        {invoice.status !== "paid" && (
          <TouchableOpacity
            onPress={handleDelete}
            className="mx-4 mb-12 rounded-2xl bg-white py-4 flex-row items-center justify-center"
          >
            <Trash2 size={18} color="#EF4444" />
            <Text className="ml-2 text-base text-red-500 font-medium">
              Delete invoice
            </Text>
          </TouchableOpacity>
        )}

        {invoice.paid_at && (
          <Text className="text-xs text-gray-400 text-center px-4 mb-12">
            Paid {new Date(invoice.paid_at).toLocaleString()}
          </Text>
        )}
      </ScrollView>
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text className="px-5 mt-4 mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
      {children}
    </Text>
  );
}

function formatRelativeReminder(
  entry: { kind: string; sent_at: string } | undefined,
): string {
  if (!entry) return "never";
  const t = new Date(entry.sent_at).getTime();
  const diffMs = Date.now() - t;
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days === 0) return "earlier today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(entry.sent_at).toLocaleDateString();
}

function depositValue(invoice: Invoice): number {
  const raw = Number(invoice.deposit_amount ?? 0);
  if (raw <= 0) return 0;
  if (invoice.deposit_type === "percent") {
    return Math.round(Number(invoice.total) * (raw / 100) * 100) / 100;
  }
  return Math.min(raw, Number(invoice.total));
}

function balanceFromDeposit(invoice: Invoice): number {
  return Math.max(0, Number(invoice.total) - depositValue(invoice));
}

function Row({
  icon,
  value,
  onPress,
}: {
  icon: React.ReactNode;
  value: string;
  onPress?: () => void;
}) {
  const inner = (
    <View className="px-4 py-2 flex-row items-center border-t border-gray-100">
      {icon}
      <Text className="text-sm text-gray-700 ml-2 flex-1">{value}</Text>
    </View>
  );
  if (onPress) {
    return <TouchableOpacity onPress={onPress}>{inner}</TouchableOpacity>;
  }
  return inner;
}

function SummaryRow({
  label,
  value,
  bold,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <View className="flex-row items-center justify-between mt-1">
      <Text
        className={`text-sm ${bold ? "font-semibold text-gray-900" : "text-gray-600"}`}
      >
        {label}
      </Text>
      <Text
        className={
          bold
            ? "text-base font-semibold text-gray-900"
            : "text-sm text-gray-900"
        }
      >
        {value}
      </Text>
    </View>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "paid"
      ? "#1D9E75"
      : status === "sent"
        ? "#3B82F6"
        : status === "overdue"
          ? "#EF4444"
          : status === "cancelled"
            ? "#9B9B97"
            : "#F59E0B";
  return (
    <View
      className="px-2 py-0.5 rounded-full"
      style={{ backgroundColor: `${color}22` }}
    >
      <Text className="text-xs font-medium capitalize" style={{ color }}>
        {status}
      </Text>
    </View>
  );
}

function webConfirm(message: string): boolean {
  if (typeof window !== "undefined" && typeof window.confirm === "function") {
    return window.confirm(message);
  }
  return true;
}

function currencySymbol(code: string | null | undefined) {
  switch ((code ?? "EUR").toUpperCase()) {
    case "USD":
      return "$";
    case "GBP":
      return "£";
    case "SEK":
      return "kr ";
    default:
      return "€";
  }
}
