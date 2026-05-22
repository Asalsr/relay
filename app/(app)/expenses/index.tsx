import { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Plus, Receipt, Paperclip } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type Expense = {
  id: string;
  description: string;
  amount: number;
  currency: string;
  category: string | null;
  expense_date: string;
  billable: boolean;
  invoiced_in: string | null;
  receipt_url: string | null;
  clients: { name: string; avatar_color: string | null } | null;
  projects: { title: string } | null;
};

export default function ExpensesIndex() {
  const [rows, setRows] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("expenses")
      .select(
        "id, description, amount, currency, category, expense_date, billable, invoiced_in, receipt_url, clients(name, avatar_color), projects(title)",
      )
      .order("expense_date", { ascending: false });
    if (error) console.error("[Expenses] load failed", error);
    setRows((data as unknown as Expense[]) ?? []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Group by month
  const grouped = useMemo(() => {
    const map = new Map<string, { rows: Expense[]; total: number }>();
    for (const e of rows) {
      const k = (e.expense_date ?? "").slice(0, 7); // YYYY-MM
      const slot = map.get(k) ?? { rows: [], total: 0 };
      slot.rows.push(e);
      slot.total += Number(e.amount || 0);
      map.set(k, slot);
    }
    return Array.from(map.entries()).map(([month, group]) => ({
      month,
      ...group,
    }));
  }, [rows]);

  const allTimeTotal = rows.reduce((s, e) => s + Number(e.amount || 0), 0);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const thisMonthTotal =
    grouped.find((g) => g.month === thisMonth)?.total ?? 0;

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
        data={grouped}
        keyExtractor={(g) => g.month}
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
        ListHeaderComponent={
          rows.length > 0 ? (
            <View className="flex-row gap-3 mb-4">
              <View className="flex-1 bg-white rounded-xl px-4 py-3">
                <Text className="text-xs uppercase tracking-wider text-gray-400">
                  This month
                </Text>
                <Text className="text-lg font-semibold text-gray-900">
                  €{thisMonthTotal.toFixed(2)}
                </Text>
              </View>
              <View className="flex-1 bg-white rounded-xl px-4 py-3">
                <Text className="text-xs uppercase tracking-wider text-gray-400">
                  All time
                </Text>
                <Text className="text-lg font-semibold text-gray-900">
                  €{allTimeTotal.toFixed(2)}
                </Text>
              </View>
            </View>
          ) : null
        }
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
            <Receipt size={28} color="#9B9B97" />
            <Text className="text-sm text-gray-500 mt-3 text-center">
              No expenses yet.{"\n"}Tap the + button to log your first
              business expense.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View className="mb-4">
            <View className="flex-row items-baseline justify-between mb-2 px-1">
              <Text className="text-xs uppercase tracking-wider text-gray-400">
                {monthLabel(item.month)}
              </Text>
              <Text className="text-xs font-semibold text-gray-600">
                €{item.total.toFixed(2)}
              </Text>
            </View>
            <View className="bg-white rounded-2xl overflow-hidden">
              {item.rows.map((e, i, arr) => (
                <View key={e.id}>
                  <Row expense={e} />
                  {i < arr.length - 1 && (
                    <View className="h-px bg-gray-100 ml-12" />
                  )}
                </View>
              ))}
            </View>
          </View>
        )}
      />

      <TouchableOpacity
        onPress={() => router.push("/(app)/expenses/new" as any)}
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

function Row({ expense }: { expense: Expense }) {
  return (
    <View className="px-4 py-3 flex-row items-center">
      <View className="w-8 h-8 rounded-lg bg-surface items-center justify-center mr-3">
        <Receipt size={16} color="#1D9E75" />
      </View>
      <View className="flex-1">
        <Text className="text-base text-gray-900" numberOfLines={1}>
          {expense.description}
        </Text>
        <Text className="text-xs text-gray-500 mt-0.5" numberOfLines={1}>
          {[
            expense.category,
            expense.clients?.name,
            expense.projects?.title,
            expense.billable ? "Billable" : null,
            expense.invoiced_in ? "Invoiced" : null,
          ]
            .filter(Boolean)
            .join(" · ") || "—"}
        </Text>
      </View>
      {expense.receipt_url && (
        <TouchableOpacity
          onPress={() => Linking.openURL(expense.receipt_url!)}
          className="p-1 mr-2"
        >
          <Paperclip size={14} color="#9B9B97" />
        </TouchableOpacity>
      )}
      <Text className="text-base font-medium text-gray-900">
        {currencySymbol(expense.currency)}
        {Number(expense.amount).toFixed(2)}
      </Text>
    </View>
  );
}

function monthLabel(yyyymm: string): string {
  if (!yyyymm || yyyymm.length < 7) return yyyymm;
  const [y, m] = yyyymm.split("-");
  const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
  return d.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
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
