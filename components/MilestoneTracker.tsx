import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Plus, Check, Trash2, X } from "lucide-react-native";
import { supabase } from "../lib/supabase";

type Milestone = {
  id: string;
  project_id: string;
  title: string;
  amount: number | null;
  status: "pending" | "in_progress" | "completed" | "paid";
  due_date: string | null;
  completed_at: string | null;
  created_at: string;
};

const STATUS_ORDER: Milestone["status"][] = [
  "pending",
  "in_progress",
  "completed",
  "paid",
];

const STATUS_COLORS: Record<Milestone["status"], string> = {
  pending: "#9B9B97",
  in_progress: "#F59E0B",
  completed: "#3B82F6",
  paid: "#1D9E75",
};

export default function MilestoneTracker({
  projectId,
  currency,
}: {
  projectId: string;
  currency: string | null | undefined;
}) {
  const [items, setItems] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("milestones")
      .select("id, project_id, title, amount, status, due_date, completed_at, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: true });
    if (error) console.error("[MilestoneTracker] load failed", error);
    setItems((data as Milestone[]) ?? []);
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAdd() {
    if (!title.trim()) return;
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      Alert.alert("Date format", "Due date should be YYYY-MM-DD or empty.");
      return;
    }
    if (amount && Number.isNaN(parseFloat(amount))) {
      Alert.alert("Invalid amount", "Amount must be a number.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("milestones").insert({
      project_id: projectId,
      title: title.trim(),
      amount: amount ? parseFloat(amount) : null,
      due_date: dueDate || null,
      status: "pending",
    });
    setSaving(false);
    if (error) {
      Alert.alert("Could not save", error.message);
      return;
    }
    setTitle("");
    setAmount("");
    setDueDate("");
    setAdding(false);
    await load();
  }

  async function cycleStatus(m: Milestone) {
    const idx = STATUS_ORDER.indexOf(m.status);
    const next = STATUS_ORDER[(idx + 1) % STATUS_ORDER.length];
    const patch: Partial<Milestone> = { status: next };
    if (next === "completed" && !m.completed_at) {
      (patch as any).completed_at = new Date().toISOString();
    }
    if (next === "pending") {
      (patch as any).completed_at = null;
    }
    const { error } = await supabase
      .from("milestones")
      .update(patch)
      .eq("id", m.id);
    if (error) {
      Alert.alert("Could not update", error.message);
      return;
    }
    await load();
  }

  async function handleDelete(m: Milestone) {
    const confirmed =
      typeof window !== "undefined" && typeof window.confirm === "function"
        ? window.confirm(`Delete milestone "${m.title}"?`)
        : true;
    if (!confirmed) return;
    const { error } = await supabase.from("milestones").delete().eq("id", m.id);
    if (error) {
      Alert.alert("Could not delete", error.message);
      return;
    }
    await load();
  }

  const completed = items.filter(
    (m) => m.status === "completed" || m.status === "paid",
  ).length;
  const symbol = currencySymbol(currency);
  const totalAmount = items.reduce((s, m) => s + Number(m.amount || 0), 0);
  const paidAmount = items
    .filter((m) => m.status === "paid")
    .reduce((s, m) => s + Number(m.amount || 0), 0);

  if (loading) {
    return (
      <View className="mx-4 bg-white rounded-2xl px-4 py-4 items-center">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  return (
    <View>
      <View className="px-4 mb-2 flex-row items-center justify-between">
        <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400">
          Milestones ({items.length})
        </Text>
        {!adding && (
          <TouchableOpacity
            onPress={() => setAdding(true)}
            className="flex-row items-center"
          >
            <Plus size={14} color="#1D9E75" />
            <Text className="text-xs font-medium text-primary ml-1">
              Add milestone
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {items.length > 0 && (
        <View className="mx-4 bg-white rounded-2xl px-4 py-3 mb-2">
          <View className="flex-row items-center justify-between mb-2">
            <Text className="text-xs text-gray-500">
              {completed} of {items.length} complete
              {totalAmount > 0
                ? ` · ${symbol}${paidAmount.toFixed(0)} / ${symbol}${totalAmount.toFixed(0)} paid`
                : ""}
            </Text>
          </View>
          <View className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <View
              className="h-full bg-primary"
              style={{
                width: `${items.length === 0 ? 0 : (completed / items.length) * 100}%`,
              }}
            />
          </View>
        </View>
      )}

      <View className="mx-4 bg-white rounded-2xl overflow-hidden mb-2">
        {items.length === 0 && !adding && (
          <Text className="px-4 py-4 text-sm text-gray-400 text-center">
            No milestones yet.
          </Text>
        )}
        {items.map((m, i) => (
          <View key={m.id}>
            <View className="px-4 py-3 flex-row items-center">
              <TouchableOpacity
                onPress={() => cycleStatus(m)}
                className="w-7 h-7 rounded-full items-center justify-center mr-3"
                style={{
                  backgroundColor: `${STATUS_COLORS[m.status]}22`,
                  borderWidth: 1.5,
                  borderColor: STATUS_COLORS[m.status],
                }}
              >
                {(m.status === "completed" || m.status === "paid") && (
                  <Check size={14} color={STATUS_COLORS[m.status]} />
                )}
              </TouchableOpacity>
              <View className="flex-1">
                <Text
                  className={`text-base ${m.status === "paid" ? "text-gray-500 line-through" : "text-gray-900"}`}
                  numberOfLines={2}
                >
                  {m.title}
                </Text>
                <Text className="text-xs text-gray-500 mt-0.5">
                  <Text
                    className="capitalize font-medium"
                    style={{ color: STATUS_COLORS[m.status] }}
                  >
                    {m.status.replace("_", " ")}
                  </Text>
                  {m.amount
                    ? ` · ${symbol}${Number(m.amount).toFixed(2)}`
                    : ""}
                  {m.due_date ? ` · due ${m.due_date}` : ""}
                </Text>
              </View>
              <TouchableOpacity onPress={() => handleDelete(m)} className="p-2">
                <Trash2 size={14} color="#9B9B97" />
              </TouchableOpacity>
            </View>
            {i < items.length - 1 && <View className="h-px bg-gray-100 ml-14" />}
          </View>
        ))}

        {adding && (
          <View className={`px-4 py-3 ${items.length > 0 ? "border-t border-gray-100" : ""}`}>
            <TextInput
              className="bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100 mb-2"
              placeholder="Milestone title"
              value={title}
              onChangeText={setTitle}
              autoFocus
            />
            <View className="flex-row gap-2 mb-2">
              <TextInput
                className="flex-1 bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100"
                placeholder={`Amount (${symbol.trim() || "€"})`}
                value={amount}
                onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, ""))}
                keyboardType="decimal-pad"
              />
              <TextInput
                className="flex-1 bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100"
                placeholder="Due (YYYY-MM-DD)"
                value={dueDate}
                onChangeText={setDueDate}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={handleAdd}
                disabled={saving || !title.trim()}
                className={`flex-1 rounded-lg py-2 items-center ${
                  saving || !title.trim() ? "bg-primary/60" : "bg-primary"
                }`}
              >
                <Text className="text-white text-sm font-medium">
                  {saving ? "Saving…" : "Save"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setAdding(false);
                  setTitle("");
                  setAmount("");
                  setDueDate("");
                }}
                className="w-10 h-10 rounded-lg items-center justify-center"
              >
                <X size={16} color="#6B6B68" />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {items.length > 0 && (
        <Text className="px-4 text-xs text-gray-400 mb-4">
          Tap the circle to cycle status: pending → in progress → completed → paid.
        </Text>
      )}
    </View>
  );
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
