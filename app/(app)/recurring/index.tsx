import { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import {
  Plus,
  Repeat,
  Pause,
  Play,
  Trash2,
} from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type Row = {
  id: string;
  name: string | null;
  frequency: "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
  next_run_at: string;
  last_run_at: string | null;
  status: "active" | "paused" | "cancelled" | "completed";
  currency: string;
  line_items: { quantity: number; unit_price: number }[];
  clients: { name: string; avatar_color: string | null } | null;
};

export default function RecurringIndex() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("recurring_invoices")
      .select(
        "id, name, frequency, next_run_at, last_run_at, status, currency, line_items, clients(name, avatar_color)",
      )
      .order("status", { ascending: true })
      .order("next_run_at", { ascending: true });
    if (error) console.error("[recurring] load failed", error);
    setRows((data as unknown as Row[]) ?? []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function setStatus(id: string, status: Row["status"]) {
    const confirmed =
      status === "cancelled"
        ? Platform.OS === "web" && typeof window !== "undefined"
          ? window.confirm(
              "Cancel this recurring invoice? No more drafts will be created.",
            )
          : true
        : true;
    if (!confirmed) return;
    const { error } = await supabase
      .from("recurring_invoices")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      Alert.alert("Could not update", error.message);
      return;
    }
    await load();
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-surface">
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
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
        ListEmptyComponent={
          <View className="bg-white rounded-2xl p-8 items-center mt-2">
            <Repeat size={28} color="#9B9B97" />
            <Text className="text-sm text-gray-500 mt-3 text-center">
              No recurring invoices yet.{"\n"}Tap the + button to set up a
              retainer.
            </Text>
          </View>
        }
        renderItem={({ item }) => <Row row={item} setStatus={setStatus} />}
      />

      <TouchableOpacity
        onPress={() => router.push("/(app)/recurring/new" as any)}
        className="absolute bottom-6 right-6 w-14 h-14 rounded-full bg-primary items-center justify-center"
        style={{
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.15,
          shadowRadius: 8,
          elevation: 4,
        }}
      >
        <Plus size={28} color="white" />
      </TouchableOpacity>
    </View>
  );
}

function Row({
  row,
  setStatus,
}: {
  row: Row;
  setStatus: (id: string, s: Row["status"]) => void;
}) {
  const amount = row.line_items.reduce(
    (s, li) => s + (li.quantity || 0) * (li.unit_price || 0),
    0,
  );
  const nextRun = new Date(row.next_run_at);
  const nextLabel =
    row.status === "active"
      ? `Next ${nextRun.toLocaleDateString([], {
          month: "short",
          day: "numeric",
        })}`
      : row.status;
  return (
    <View className="bg-white rounded-2xl px-4 py-3 mb-2">
      <View className="flex-row items-center">
        <View
          className="w-10 h-10 rounded-lg items-center justify-center mr-3"
          style={{
            backgroundColor: row.clients?.avatar_color ?? "#1D9E75",
          }}
        >
          <Repeat size={16} color="white" />
        </View>
        <View className="flex-1">
          <Text className="text-base text-gray-900" numberOfLines={1}>
            {row.name ?? `${row.frequency} retainer`}
          </Text>
          <Text className="text-xs text-gray-500 mt-0.5">
            {row.clients?.name ?? "—"} · {currencySymbol(row.currency)}
            {amount.toFixed(2)} / {row.frequency}
          </Text>
        </View>
        <StatusBadge status={row.status} />
      </View>

      <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-gray-100">
        <Text className="text-xs text-gray-500">{nextLabel}</Text>
        <View className="flex-row gap-1">
          {row.status === "active" && (
            <TouchableOpacity
              onPress={() => setStatus(row.id, "paused")}
              className="px-2 py-1 rounded-lg bg-surface flex-row items-center"
            >
              <Pause size={12} color="#6B6B68" />
              <Text className="text-xs text-gray-700 ml-1">Pause</Text>
            </TouchableOpacity>
          )}
          {row.status === "paused" && (
            <TouchableOpacity
              onPress={() => setStatus(row.id, "active")}
              className="px-2 py-1 rounded-lg bg-surface flex-row items-center"
            >
              <Play size={12} color="#1D9E75" />
              <Text className="text-xs text-primary ml-1">Resume</Text>
            </TouchableOpacity>
          )}
          {(row.status === "active" || row.status === "paused") && (
            <TouchableOpacity
              onPress={() => setStatus(row.id, "cancelled")}
              className="px-2 py-1 rounded-lg bg-surface flex-row items-center"
            >
              <Trash2 size={12} color="#EF4444" />
              <Text className="text-xs text-red-500 ml-1">Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "active"
      ? "#1D9E75"
      : status === "paused"
        ? "#EF9F27"
        : "#9B9B97";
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

function currencySymbol(code: string | null | undefined): string {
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
