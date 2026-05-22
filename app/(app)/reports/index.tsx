import { useCallback, useMemo, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { TrendingUp, AlertCircle, Users, Clock } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { formatHours } from "../../../lib/time";

type InvoiceRow = {
  id: string;
  total: number;
  currency: string | null;
  status: string;
  due_date: string | null;
  paid_at: string | null;
  created_at: string;
  client_id: string;
  clients: { name: string; avatar_color: string | null } | null;
};
type ExpenseRow = {
  amount: number;
  currency: string | null;
  expense_date: string;
  category: string | null;
};
type TimeRow = {
  duration_seconds: number;
  hourly_rate: number | null;
  started_at: string;
  billable: boolean;
};

export default function ReportsScreen() {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [i, e, t] = await Promise.all([
      supabase
        .from("invoices")
        .select(
          "id, total, currency, status, due_date, paid_at, created_at, client_id, clients(name, avatar_color)",
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("expenses")
        .select("amount, currency, expense_date, category"),
      supabase
        .from("time_entries")
        .select("duration_seconds, hourly_rate, started_at, billable")
        .not("ended_at", "is", null),
    ]);
    setInvoices((i.data as unknown as InvoiceRow[]) ?? []);
    setExpenses((e.data as unknown as ExpenseRow[]) ?? []);
    setTimeEntries((t.data as unknown as TimeRow[]) ?? []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const stats = useMemo(() => {
    const now = new Date();
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    // Currency: use the first invoice's currency as the report currency.
    // Mixed-currency totals are summed in their native units — a known v1
    // limitation, noted in a hint at the bottom of the page.
    const reportCurrency = invoices[0]?.currency ?? "EUR";

    // Revenue this year
    const paidThisYear = invoices
      .filter(
        (i) =>
          i.status === "paid" &&
          i.paid_at &&
          new Date(i.paid_at) >= yearStart,
      )
      .reduce((s, i) => s + Number(i.total || 0), 0);

    // Outstanding
    const outstanding = invoices
      .filter((i) => i.status === "sent" || i.status === "overdue")
      .reduce((s, i) => s + Number(i.total || 0), 0);

    // Expenses YTD
    const expensesYTD = expenses
      .filter((e) => new Date(e.expense_date) >= yearStart)
      .reduce((s, e) => s + Number(e.amount || 0), 0);

    // Last 12 months revenue
    const months: { key: string; label: string; total: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      months.push({
        key,
        label: d.toLocaleDateString(undefined, { month: "short" }),
        total: 0,
      });
    }
    for (const i of invoices) {
      if (i.status !== "paid" || !i.paid_at) continue;
      const d = new Date(i.paid_at);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const slot = months.find((m) => m.key === k);
      if (slot) slot.total += Number(i.total || 0);
    }
    const monthsMax = Math.max(1, ...months.map((m) => m.total));

    // Aging buckets for unpaid (sent or overdue)
    const buckets = {
      current: 0,
      "1-30": 0,
      "31-60": 0,
      "60+": 0,
    } as Record<string, number>;
    for (const i of invoices) {
      if (i.status !== "sent" && i.status !== "overdue") continue;
      if (!i.due_date) continue;
      const due = new Date(i.due_date);
      const days = Math.floor(
        (now.getTime() - due.getTime()) / (24 * 60 * 60 * 1000),
      );
      const amt = Number(i.total || 0);
      if (days <= 0) buckets.current += amt;
      else if (days <= 30) buckets["1-30"] += amt;
      else if (days <= 60) buckets["31-60"] += amt;
      else buckets["60+"] += amt;
    }

    // Top clients by total billed (paid + sent + overdue, not draft/cancelled)
    const clientTotals = new Map<
      string,
      { name: string; color: string | null; total: number }
    >();
    for (const i of invoices) {
      if (i.status === "draft" || i.status === "cancelled") continue;
      const c = i.clients;
      if (!c) continue;
      const slot = clientTotals.get(i.client_id) ?? {
        name: c.name,
        color: c.avatar_color,
        total: 0,
      };
      slot.total += Number(i.total || 0);
      clientTotals.set(i.client_id, slot);
    }
    const topClients = Array.from(clientTotals.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
    const clientsMax = Math.max(1, ...topClients.map((c) => c.total));

    // Time this month
    const timeThisMonth = timeEntries
      .filter((te) => new Date(te.started_at) >= monthStart)
      .reduce((s, te) => s + (te.duration_seconds || 0), 0);
    const billableThisMonthEarn = timeEntries
      .filter(
        (te) =>
          te.billable &&
          te.hourly_rate &&
          new Date(te.started_at) >= monthStart,
      )
      .reduce(
        (s, te) => s + ((te.duration_seconds || 0) / 3600) * Number(te.hourly_rate),
        0,
      );

    // Mixed-currency hint
    const distinctCurrencies = new Set(
      invoices.map((i) => (i.currency ?? "EUR").toUpperCase()),
    );
    const mixedCurrency = distinctCurrencies.size > 1;

    return {
      reportCurrency,
      paidThisYear,
      outstanding,
      expensesYTD,
      months,
      monthsMax,
      buckets,
      topClients,
      clientsMax,
      timeThisMonth,
      billableThisMonthEarn,
      mixedCurrency,
    };
  }, [invoices, expenses, timeEntries]);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  const symbol = currencySymbol(stats.reportCurrency);

  if (
    invoices.length === 0 &&
    expenses.length === 0 &&
    timeEntries.length === 0
  ) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <TrendingUp size={36} color="#9B9B97" />
        <Text className="text-base text-gray-700 text-center mt-3">
          No data to report yet
        </Text>
        <Text className="text-sm text-gray-500 text-center mt-1">
          Send an invoice, log an expense, or track some time and your reports
          will populate here.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-surface"
      contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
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
    >
      {/* Headline stats */}
      <View className="flex-row gap-3 mb-4">
        <StatCard
          icon={<TrendingUp size={16} color="#1D9E75" />}
          label="Paid this year"
          value={`${symbol}${stats.paidThisYear.toFixed(0)}`}
          color="primary"
        />
        <StatCard
          icon={<AlertCircle size={16} color="#E24B4A" />}
          label="Outstanding"
          value={`${symbol}${stats.outstanding.toFixed(0)}`}
          color="red"
        />
      </View>
      <View className="flex-row gap-3 mb-6">
        <StatCard
          label="Expenses YTD"
          value={`${symbol}${stats.expensesYTD.toFixed(0)}`}
        />
        <StatCard
          label="Net YTD"
          value={`${symbol}${(stats.paidThisYear - stats.expensesYTD).toFixed(0)}`}
          color={
            stats.paidThisYear - stats.expensesYTD >= 0 ? "primary" : "red"
          }
        />
      </View>

      {/* Revenue last 12 months */}
      <SectionTitle>Revenue · last 12 months</SectionTitle>
      <View className="bg-white rounded-2xl p-4 mb-4">
        {stats.months.map((m) => {
          const pct =
            stats.monthsMax > 0 ? (m.total / stats.monthsMax) * 100 : 0;
          return (
            <View key={m.key} className="flex-row items-center mb-2">
              <Text className="text-xs text-gray-500 w-10">{m.label}</Text>
              <View className="flex-1 h-5 bg-gray-100 rounded mx-2 overflow-hidden">
                <View
                  className="h-5 bg-primary"
                  style={{ width: `${pct}%` }}
                />
              </View>
              <Text className="text-xs text-gray-700 w-20 text-right">
                {m.total > 0 ? `${symbol}${m.total.toFixed(0)}` : "—"}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Aging */}
      {stats.outstanding > 0 && (
        <>
          <SectionTitle>Unpaid aging</SectionTitle>
          <View className="bg-white rounded-2xl p-4 mb-4">
            {(["current", "1-30", "31-60", "60+"] as const).map((k) => {
              const v = stats.buckets[k];
              const pct =
                stats.outstanding > 0 ? (v / stats.outstanding) * 100 : 0;
              const isOld = k === "31-60" || k === "60+";
              return (
                <View key={k} className="flex-row items-center mb-2">
                  <Text className="text-xs text-gray-500 w-16">
                    {k === "current"
                      ? "Current"
                      : k === "60+"
                        ? "60+ days"
                        : `${k} days`}
                  </Text>
                  <View className="flex-1 h-5 bg-gray-100 rounded mx-2 overflow-hidden">
                    <View
                      className="h-5"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: isOld ? "#E24B4A" : "#EF9F27",
                      }}
                    />
                  </View>
                  <Text className="text-xs text-gray-700 w-20 text-right">
                    {symbol}
                    {v.toFixed(0)}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}

      {/* Top clients */}
      {stats.topClients.length > 0 && (
        <>
          <SectionTitle>Top clients · lifetime billed</SectionTitle>
          <View className="bg-white rounded-2xl p-4 mb-4">
            {stats.topClients.map((c, i) => {
              const pct =
                stats.clientsMax > 0 ? (c.total / stats.clientsMax) * 100 : 0;
              return (
                <View key={i} className="flex-row items-center mb-2">
                  <View
                    className="w-6 h-6 rounded-full items-center justify-center mr-2"
                    style={{ backgroundColor: c.color ?? "#1D9E75" }}
                  >
                    <Text className="text-white text-xs font-semibold">
                      {c.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <Text
                    className="text-xs text-gray-700 flex-1"
                    numberOfLines={1}
                  >
                    {c.name}
                  </Text>
                  <View className="w-32 h-4 bg-gray-100 rounded mx-2 overflow-hidden">
                    <View
                      className="h-4 bg-primary"
                      style={{ width: `${pct}%` }}
                    />
                  </View>
                  <Text className="text-xs text-gray-900 w-20 text-right">
                    {symbol}
                    {c.total.toFixed(0)}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}

      {/* Time */}
      {stats.timeThisMonth > 0 && (
        <>
          <SectionTitle>Time tracked · this month</SectionTitle>
          <View className="bg-white rounded-2xl p-4 mb-4">
            <View className="flex-row items-center mb-2">
              <Clock size={18} color="#1D9E75" />
              <Text className="ml-2 text-2xl font-semibold text-gray-900">
                {formatHours(stats.timeThisMonth)}
              </Text>
            </View>
            {stats.billableThisMonthEarn > 0 && (
              <Text className="text-sm text-gray-500">
                {symbol}
                {stats.billableThisMonthEarn.toFixed(2)} billable earnings
              </Text>
            )}
          </View>
        </>
      )}

      {stats.mixedCurrency && (
        <Text className="text-xs text-gray-400 text-center px-4 mt-2">
          Heads up: invoices use multiple currencies — totals here sum them
          natively without conversion.
        </Text>
      )}
    </ScrollView>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2 ml-1">
      {children}
    </Text>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  color?: "primary" | "red" | "default";
}) {
  const colorClass =
    color === "primary"
      ? "text-primary"
      : color === "red"
        ? "text-red-500"
        : "text-gray-900";
  return (
    <View className="flex-1 bg-white rounded-2xl px-4 py-3">
      <View className="flex-row items-center mb-1">
        {icon}
        <Text className="text-xs uppercase tracking-wider text-gray-400 ml-1">
          {label}
        </Text>
      </View>
      <Text className={`text-lg font-semibold ${colorClass}`}>{value}</Text>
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
