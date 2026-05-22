import { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Plus, Search, FileSignature } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type EstimateRow = {
  id: string;
  estimate_number: string | null;
  total: number;
  currency: string | null;
  status:
    | "draft"
    | "sent"
    | "accepted"
    | "declined"
    | "expired"
    | "converted";
  valid_until: string | null;
  created_at: string;
  clients: { name: string; avatar_color: string | null } | null;
};

const STATUS_FILTERS = [
  "all",
  "draft",
  "sent",
  "accepted",
  "converted",
  "declined",
] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

export default function EstimatesScreen() {
  const [rows, setRows] = useState<EstimateRow[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("estimates")
      .select(
        "id, estimate_number, total, currency, status, valid_until, created_at, clients(name, avatar_color)",
      )
      .order("created_at", { ascending: false });
    if (error) console.error("[EstimatesScreen] load failed", error);
    setRows((data as unknown as EstimateRow[]) ?? []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          (r.estimate_number ?? "").toLowerCase().includes(q) ||
          (r.clients?.name ?? "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [rows, filter, search]);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-surface">
      <View className="px-4 pt-3">
        <View className="bg-white rounded-xl flex-row items-center px-3 py-2 mb-3">
          <Search size={16} color="#9B9B97" />
          <TextInput
            className="ml-2 flex-1 text-base text-gray-900"
            placeholder="Search estimates"
            placeholderTextColor="#9B9B97"
            value={search}
            onChangeText={setSearch}
          />
        </View>
        <View className="flex-row gap-2 mb-3 flex-wrap">
          {STATUS_FILTERS.map((s) => (
            <TouchableOpacity
              key={s}
              onPress={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-full ${
                filter === s ? "bg-primary" : "bg-white border border-gray-100"
              }`}
            >
              <Text
                className={`text-xs font-medium capitalize ${
                  filter === s ? "text-white" : "text-gray-700"
                }`}
              >
                {s}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingTop: 0, paddingBottom: 96 }}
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
            <FileSignature size={28} color="#9B9B97" />
            <Text className="text-sm text-gray-500 mt-3 text-center">
              {rows.length === 0
                ? "No estimates yet.\nTap the + button to send your first quote."
                : "No matches for this filter."}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => router.push(`/(app)/estimates/${item.id}` as any)}
            className="bg-white rounded-2xl px-4 py-3 mb-2 flex-row items-center"
          >
            <View
              className="w-10 h-10 rounded-lg items-center justify-center mr-3"
              style={{
                backgroundColor: item.clients?.avatar_color ?? "#1D9E75",
              }}
            >
              <FileSignature size={18} color="white" />
            </View>
            <View className="flex-1">
              <Text className="text-base text-gray-900" numberOfLines={1}>
                {item.estimate_number ?? "Draft estimate"}
              </Text>
              <Text className="text-xs text-gray-500 mt-0.5">
                {item.clients?.name ?? "—"} · {currencySymbol(item.currency)}
                {Number(item.total).toFixed(2)}
              </Text>
            </View>
            <StatusBadge status={item.status} />
          </TouchableOpacity>
        )}
      />

      <TouchableOpacity
        onPress={() => router.push("/(app)/estimates/new" as any)}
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
