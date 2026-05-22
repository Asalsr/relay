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
import {
  Stack,
  router,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import {
  Send,
  Copy,
  Trash2,
  Download,
  Pencil,
  ExternalLink,
  CheckCircle2,
} from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { apiUrl } from "../../../lib/api";
import { portalShareUrl } from "../../../lib/portal-url";
import { copyToClipboard } from "../../../lib/clipboard";

type Estimate = {
  id: string;
  estimate_number: string | null;
  line_items: {
    description: string;
    quantity: number;
    unit_price: number;
  }[];
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  currency: string;
  status: "draft" | "sent" | "accepted" | "declined" | "expired" | "converted";
  valid_until: string | null;
  accepted_at: string | null;
  declined_at: string | null;
  converted_invoice_id: string | null;
  discount_amount: number | null;
  discount_type: "flat" | "percent" | null;
  discount_label: string | null;
  notes: string | null;
  client_id: string;
  clients: {
    id: string;
    name: string;
    company: string | null;
    avatar_color: string | null;
    portal_token: string | null;
  } | null;
};

export default function EstimateDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [est, setEst] = useState<Estimate | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [customDomain, setCustomDomain] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from("estimates")
      .select(
        "id, estimate_number, line_items, subtotal, tax_rate, tax_amount, total, currency, status, valid_until, accepted_at, declined_at, converted_invoice_id, discount_amount, discount_type, discount_label, notes, client_id, clients(id, name, company, avatar_color, portal_token)",
      )
      .eq("id", id)
      .single();
    if (error) console.error("[EstimateDetail] load failed", error);
    setEst((data as unknown as Estimate) ?? null);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: u } = await supabase
        .from("users")
        .select("portal_custom_domain")
        .eq("id", user.id)
        .maybeSingle();
      setCustomDomain(u?.portal_custom_domain ?? null);
    }
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function crossAlert(title: string, message: string) {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  }

  function webConfirm(msg: string): boolean {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      return window.confirm(msg);
    }
    return true;
  }

  async function handleSend() {
    if (!est) return;
    setBusy(true);
    const { error } = await supabase
      .from("estimates")
      .update({ status: "sent", updated_at: new Date().toISOString() })
      .eq("id", est.id);
    setBusy(false);
    if (error) {
      crossAlert("Could not send", error.message);
      return;
    }
    crossAlert(
      "Estimate sent",
      "Share the portal link below. Your client can accept or decline directly from their portal.",
    );
    await load();
  }

  async function handleCopyPortalLink() {
    if (!est?.clients?.portal_token) return;
    const url = portalShareUrl(est.clients.portal_token, customDomain);
    const ok = await copyToClipboard(url);
    if (ok) Alert.alert("Copied", "Portal link copied to clipboard.");
    else Alert.alert("Portal link", url);
  }

  async function handleDownloadPdf() {
    if (!est) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert("Not signed in", "Please sign in again.");
      return;
    }
    const url = apiUrl(
      `/api/estimates/${est.id}/pdf?userId=${encodeURIComponent(user.id)}`,
    );
    Linking.openURL(url).catch(() =>
      Alert.alert("Could not open PDF", "Please try again."),
    );
  }

  async function handleDelete() {
    if (!est) return;
    const confirmed = webConfirm(
      `Delete ${est.estimate_number ?? "this estimate"}? This cannot be undone.`,
    );
    if (!confirmed) return;
    const { error } = await supabase
      .from("estimates")
      .delete()
      .eq("id", est.id);
    if (error) {
      Alert.alert("Could not delete", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/estimates" as any);
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }
  if (!est) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-500 text-center">
          Estimate not found.
        </Text>
      </View>
    );
  }

  const symbol = currencySymbol(est.currency);

  return (
    <>
      <Stack.Screen
        options={{ title: est.estimate_number ?? "Estimate" }}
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
                {Number(est.total).toFixed(2)}
              </Text>
              <Text className="text-sm text-gray-500 mt-1">
                {est.estimate_number ?? "Draft estimate"}
              </Text>
            </View>
            <StatusBadge status={est.status} />
          </View>
        </View>

        {est.clients && (
          <View className="mx-4 bg-white rounded-2xl px-4 py-3 mt-4 mb-3">
            <TouchableOpacity
              onPress={() => router.push(`/(app)/clients/${est.client_id}`)}
              className="flex-row items-center"
            >
              <View
                className="w-10 h-10 rounded-full items-center justify-center mr-3"
                style={{
                  backgroundColor: est.clients.avatar_color ?? "#1D9E75",
                }}
              >
                <Text className="text-white font-semibold">
                  {est.clients.name.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View className="flex-1">
                <Text className="text-base text-gray-900">
                  {est.clients.name}
                </Text>
                {est.clients.company && (
                  <Text className="text-xs text-gray-500 mt-0.5">
                    {est.clients.company}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
            {est.valid_until && (
              <Text className="text-xs text-gray-500 mt-2 pt-2 border-t border-gray-100">
                Valid until {est.valid_until}
              </Text>
            )}
          </View>
        )}

        <SectionTitle>Items</SectionTitle>
        <View className="mx-4 bg-white rounded-2xl px-4 py-3 mb-3">
          {est.line_items.map((li, i) => {
            const lineTotal = li.quantity * li.unit_price;
            return (
              <View
                key={i}
                className={`py-2 ${
                  i < est.line_items.length - 1
                    ? "border-b border-gray-100"
                    : ""
                }`}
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
            value={`${symbol}${Number(est.subtotal).toFixed(2)}`}
          />
          {Number(est.discount_amount ?? 0) > 0 && (
            <SummaryRow
              label={
                est.discount_label ||
                `Discount${
                  est.discount_type === "percent"
                    ? ` (${Number(est.discount_amount).toFixed(0)}%)`
                    : ""
                }`
              }
              value={`−${symbol}${(est.discount_type === "percent"
                ? Number(est.subtotal) *
                  (Number(est.discount_amount) / 100)
                : Number(est.discount_amount)
              ).toFixed(2)}`}
            />
          )}
          {Number(est.tax_amount) > 0 && (
            <SummaryRow
              label={`Tax (${Number(est.tax_rate)}%)`}
              value={`${symbol}${Number(est.tax_amount).toFixed(2)}`}
            />
          )}
          <View className="h-px bg-gray-100 my-2" />
          <SummaryRow
            label="Total"
            value={`${symbol}${Number(est.total).toFixed(2)}`}
            bold
          />
        </View>

        {est.notes && (
          <>
            <SectionTitle>Notes</SectionTitle>
            <View className="mx-4 bg-white rounded-2xl px-4 py-3 mb-6">
              <Text className="text-sm text-gray-700">{est.notes}</Text>
            </View>
          </>
        )}

        {est.status === "converted" && est.converted_invoice_id && (
          <TouchableOpacity
            onPress={() =>
              router.push(`/(app)/invoices/${est.converted_invoice_id}`)
            }
            className="mx-4 mb-3 rounded-2xl bg-primary py-4 flex-row items-center justify-center"
          >
            <CheckCircle2 size={18} color="white" />
            <Text className="ml-2 text-base text-white font-semibold">
              Open the invoice
            </Text>
          </TouchableOpacity>
        )}

        {(est.status === "sent" || est.status === "draft") &&
          est.clients?.portal_token && (
            <View className="mx-4 mb-3 bg-white rounded-2xl px-4 py-3">
              <Text className="text-xs text-gray-400 uppercase tracking-wider mb-2">
                Portal link
              </Text>
              <Text className="text-sm text-primary mb-3" numberOfLines={1}>
                {portalShareUrl(est.clients.portal_token!, customDomain)}
              </Text>
              <View className="flex-row gap-2">
                <TouchableOpacity
                  onPress={handleCopyPortalLink}
                  className="flex-1 bg-primary rounded-xl py-2.5 flex-row items-center justify-center"
                >
                  <Copy size={14} color="white" />
                  <Text className="text-white text-sm font-medium ml-1.5">
                    Copy link
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    Linking.openURL(
                      portalShareUrl(est.clients!.portal_token!, customDomain),
                    )
                  }
                  className="flex-1 border border-primary rounded-xl py-2.5 flex-row items-center justify-center"
                >
                  <ExternalLink size={14} color="#1D9E75" />
                  <Text className="text-primary text-sm font-medium ml-1.5">
                    Open
                  </Text>
                </TouchableOpacity>
              </View>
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

        {est.status === "draft" && (
          <>
            <TouchableOpacity
              onPress={() =>
                router.push(`/(app)/estimates/new?id=${est.id}` as any)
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
              disabled={busy}
              className={`mx-4 mb-3 rounded-2xl py-4 flex-row items-center justify-center ${
                busy ? "bg-primary/60" : "bg-primary"
              }`}
            >
              {busy ? (
                <ActivityIndicator color="white" />
              ) : (
                <>
                  <Send size={18} color="white" />
                  <Text className="ml-2 text-base text-white font-semibold">
                    Mark sent &amp; share
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </>
        )}

        {est.status !== "converted" && (
          <TouchableOpacity
            onPress={handleDelete}
            className="mx-4 mb-12 rounded-2xl bg-white py-4 flex-row items-center justify-center"
          >
            <Trash2 size={18} color="#EF4444" />
            <Text className="ml-2 text-base text-red-500 font-medium">
              Delete estimate
            </Text>
          </TouchableOpacity>
        )}

        {est.accepted_at && est.status !== "converted" && (
          <Text className="text-xs text-gray-400 text-center px-4 mb-12">
            Accepted {new Date(est.accepted_at).toLocaleString()}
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
    <View className="flex-row items-center justify-between py-1">
      <Text
        className={`${bold ? "text-base font-semibold text-gray-900" : "text-sm text-gray-600"}`}
      >
        {label}
      </Text>
      <Text
        className={`${bold ? "text-base font-semibold text-gray-900" : "text-sm text-gray-900"}`}
      >
        {value}
      </Text>
    </View>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "accepted" || status === "converted"
      ? "#1D9E75"
      : status === "declined" || status === "expired"
        ? "#E24B4A"
        : status === "draft"
          ? "#6B6B68"
          : "#EF9F27";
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

function currencySymbol(code: string | null): string {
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
