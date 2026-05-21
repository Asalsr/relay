import { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Plus, Search, FileText } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type InvoiceRow = {
  id: string;
  invoice_number: string | null;
  total: number;
  currency: string | null;
  status: "draft" | "sent" | "paid" | "overdue" | "cancelled";
  due_date: string | null;
  created_at: string;
  clients: { name: string; avatar_color: string | null } | null;
};

const STATUS_FILTERS = ["all", "draft", "sent", "paid", "overdue"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

export default function InvoicesScreen() {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("invoices")
      .select(
        "id, invoice_number, total, currency, status, due_date, created_at, clients(name, avatar_color)",
      )
      .order("created_at", { ascending: false });
    if (error) console.error("[InvoicesScreen] load failed", error);
    setInvoices((data as unknown as InvoiceRow[]) ?? []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const totals = useMemo(() => {
    const sum = (status: InvoiceRow["status"]) =>
      invoices
        .filter((i) => i.status === status)
        .reduce((s, i) => s + Number(i.total || 0), 0);
    return {
      unpaid: sum("sent") + sum("overdue"),
      paid: sum("paid"),
    };
  }, [invoices]);

  const filtered = invoices.filter((inv) => {
    if (filter !== "all") {
      // Filter against the *displayed* status, not the raw DB column. "overdue"
      // never lives in the DB — it's computed from sent + past-due — so a raw
      // status check would hide all overdue rows from the Overdue pill.
      const effective = computeDisplayStatus(inv.status, inv.due_date);
      if (effective !== filter) return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (inv.invoice_number ?? "").toLowerCase().includes(q) ||
      (inv.clients?.name ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <View className="flex-1 bg-surface">
      {!loading && invoices.length > 0 && (
        <View className="px-4 pt-4 pb-2">
          <View className="flex-row gap-3 mb-3">
            <View className="flex-1 bg-white rounded-2xl px-4 py-3">
              <Text className="text-xs text-gray-400">Unpaid</Text>
              <Text className="text-xl font-semibold text-gray-900 mt-0.5">
                €{totals.unpaid.toFixed(0)}
              </Text>
            </View>
            <View className="flex-1 bg-white rounded-2xl px-4 py-3">
              <Text className="text-xs text-gray-400">Paid</Text>
              <Text className="text-xl font-semibold text-primary mt-0.5">
                €{totals.paid.toFixed(0)}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center bg-white rounded-xl px-3 py-2.5 border border-gray-100 mb-3">
            <Search size={16} color="#9B9B97" />
            <TextInput
              className="flex-1 ml-2 text-base text-gray-900"
              placeholder="Search invoices"
              placeholderTextColor="#9B9B97"
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View className="flex-row gap-2 flex-wrap">
            {STATUS_FILTERS.map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-full ${
                  filter === f ? "bg-primary" : "bg-white border border-gray-100"
                }`}
              >
                <Text
                  className={`text-xs font-medium capitalize ${
                    filter === f ? "text-white" : "text-gray-600"
                  }`}
                >
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#1D9E75" />
        </View>
      ) : filtered.length === 0 ? (
        <EmptyState hasInvoices={invoices.length > 0} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 96,
          }}
          ItemSeparatorComponent={() => <View className="h-2" />}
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
          renderItem={({ item }) => <InvoiceListRow invoice={item} />}
        />
      )}

      <TouchableOpacity
        onPress={() => router.push("/(app)/invoices/new")}
        className="absolute bottom-6 right-6 bg-primary w-14 h-14 rounded-full items-center justify-center shadow-lg"
        style={{ elevation: 4 }}
      >
        <Plus size={26} color="white" />
      </TouchableOpacity>
    </View>
  );
}

function InvoiceListRow({ invoice }: { invoice: InvoiceRow }) {
  const color = invoice.clients?.avatar_color || "#1D9E75";
  const displayStatus = computeDisplayStatus(invoice.status, invoice.due_date);
  const symbol = currencySymbol(invoice.currency);

  return (
    <TouchableOpacity
      onPress={() => router.push(`/(app)/invoices/${invoice.id}`)}
      className="bg-white rounded-2xl px-4 py-3 flex-row items-center"
    >
      <View
        className="w-10 h-10 rounded-lg items-center justify-center mr-3"
        style={{ backgroundColor: `${color}22` }}
      >
        <FileText size={20} color={color} />
      </View>
      <View className="flex-1">
        <Text className="text-base font-medium text-gray-900" numberOfLines={1}>
          {invoice.invoice_number ?? "Draft invoice"}
        </Text>
        <Text className="text-sm text-gray-500 mt-0.5" numberOfLines={1}>
          {invoice.clients?.name ?? "—"}
          {invoice.due_date ? ` · due ${invoice.due_date}` : ""}
        </Text>
      </View>
      <View className="items-end ml-2">
        <Text className="text-base font-semibold text-gray-900">
          {symbol}
          {Number(invoice.total ?? 0).toFixed(2)}
        </Text>
        <StatusBadge status={displayStatus} />
      </View>
    </TouchableOpacity>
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
      className="px-2 py-0.5 rounded-full mt-1"
      style={{ backgroundColor: `${color}22` }}
    >
      <Text className="text-[10px] font-medium capitalize" style={{ color }}>
        {status}
      </Text>
    </View>
  );
}

function EmptyState({ hasInvoices }: { hasInvoices: boolean }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <View className="w-16 h-16 rounded-full bg-white items-center justify-center mb-4">
        <FileText size={28} color="#1D9E75" />
      </View>
      <Text className="text-base font-medium text-gray-900 mb-1">
        {hasInvoices ? "No matches" : "No invoices yet"}
      </Text>
      <Text className="text-sm text-gray-500 text-center">
        {hasInvoices
          ? "Try a different search or filter."
          : "Tap the + button to create your first invoice."}
      </Text>
    </View>
  );
}

function computeDisplayStatus(
  status: InvoiceRow["status"],
  dueDate: string | null,
): InvoiceRow["status"] {
  if (
    status === "sent" &&
    dueDate &&
    new Date(dueDate + "T23:59:59") < new Date()
  ) {
    return "overdue";
  }
  return status;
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
