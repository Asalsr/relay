import { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  Alert,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Play, Pause, Plus, X, Trash2, Edit3 } from "lucide-react-native";
import { supabase } from "../lib/supabase";
import {
  formatDuration,
  formatHours,
  parseDurationInput,
  computeEarnings,
} from "../lib/time";

type Entry = {
  id: string;
  description: string | null;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  hourly_rate: number | null;
  currency: string | null;
  billable: boolean;
  invoiced_in: string | null;
};

type Project = {
  id: string;
  user_id: string;
  hourly_rate: number | null;
  currency: string | null;
  billing_type: string | null;
};

const FALLBACK_CURRENCY = "EUR";

function currencySymbol(code: string | null | undefined): string {
  switch ((code ?? FALLBACK_CURRENCY).toUpperCase()) {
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

export default function TimeTracker({ project }: { project: Project }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [draftDescription, setDraftDescription] = useState("");
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [manualOpen, setManualOpen] = useState(false);
  const [editing, setEditing] = useState<Entry | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const running = entries.find((e) => !e.ended_at) ?? null;

  const load = useCallback(async () => {
    const since = new Date(
      Date.now() - 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const { data, error } = await supabase
      .from("time_entries")
      .select(
        "id, description, started_at, ended_at, duration_seconds, hourly_rate, currency, billable, invoiced_in",
      )
      .eq("project_id", project.id)
      .gte("started_at", since)
      .order("started_at", { ascending: false });
    if (error) {
      console.warn("[TimeTracker] load failed", error);
    } else {
      setEntries((data as Entry[]) ?? []);
    }
    setLoading(false);
  }, [project.id]);

  useEffect(() => {
    load();
    // Subscribe so multi-device starts/stops sync live.
    const channel = supabase
      .channel(`time-entries-${project.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "time_entries",
          filter: `project_id=eq.${project.id}`,
        },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, project.id]);

  // Keep "now" ticking only while a timer is running.
  useEffect(() => {
    if (running) {
      tickRef.current = setInterval(() => setNowMs(Date.now()), 1000);
      return () => {
        if (tickRef.current) clearInterval(tickRef.current);
      };
    }
  }, [running]);

  async function startTimer() {
    if (running) return;
    setStarting(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");
      const { error } = await supabase.from("time_entries").insert({
        user_id: user.id,
        project_id: project.id,
        description: draftDescription.trim() || null,
        started_at: new Date().toISOString(),
        ended_at: null,
        hourly_rate: project.hourly_rate,
        currency: project.currency,
        billable: true,
      });
      if (error) throw error;
      setDraftDescription("");
      await load();
    } catch (e: any) {
      Alert.alert("Could not start timer", e?.message ?? "Unknown error");
    } finally {
      setStarting(false);
    }
  }

  async function stopTimer() {
    if (!running) return;
    setStopping(true);
    const { error } = await supabase
      .from("time_entries")
      .update({
        ended_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", running.id);
    setStopping(false);
    if (error) {
      Alert.alert("Could not stop timer", error.message);
      return;
    }
    await load();
  }

  async function deleteEntry(id: string) {
    const confirmed =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.confirm("Delete this entry?")
        : true;
    if (!confirmed) return;
    const { error } = await supabase.from("time_entries").delete().eq("id", id);
    if (error) Alert.alert("Could not delete", error.message);
    await load();
  }

  async function toggleBillable(entry: Entry) {
    if (entry.invoiced_in) return; // can't change once invoiced
    const { error } = await supabase
      .from("time_entries")
      .update({
        billable: !entry.billable,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entry.id);
    if (error) Alert.alert("Could not update", error.message);
    await load();
  }

  // Running-timer live duration
  const runningSeconds = running
    ? Math.max(0, Math.floor((nowMs - new Date(running.started_at).getTime()) / 1000))
    : 0;

  // Summary stats
  const billableSecs = entries
    .filter((e) => e.billable && e.duration_seconds != null)
    .reduce((s, e) => s + (e.duration_seconds || 0), 0);
  const billableEarn = entries
    .filter((e) => e.billable && e.duration_seconds != null)
    .reduce(
      (s, e) =>
        s +
        computeEarnings(
          e.duration_seconds || 0,
          e.hourly_rate ?? project.hourly_rate,
        ),
      0,
    );
  const symbol = currencySymbol(project.currency);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center py-12">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  return (
    <View className="px-4">
      {/* Timer card */}
      <View className="bg-white rounded-2xl p-4 mb-4">
        {running ? (
          <>
            <Text className="text-xs uppercase tracking-wider text-gray-400 mb-1">
              Running
            </Text>
            <Text className="text-3xl font-semibold text-gray-900 mb-1 font-mono">
              {formatDuration(runningSeconds)}
            </Text>
            <Text className="text-sm text-gray-500 mb-3" numberOfLines={1}>
              {running.description || "No description"}
            </Text>
            <TouchableOpacity
              onPress={stopTimer}
              disabled={stopping}
              className={`rounded-xl py-3 flex-row items-center justify-center ${
                stopping ? "bg-red-400" : "bg-red-500"
              }`}
            >
              <Pause size={18} color="white" />
              <Text className="ml-2 text-base text-white font-semibold">
                {stopping ? "Stopping…" : "Stop timer"}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text className="text-xs uppercase tracking-wider text-gray-400 mb-2">
              What are you working on?
            </Text>
            <TextInput
              className="bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
              placeholder="Description (optional)"
              value={draftDescription}
              onChangeText={setDraftDescription}
              onSubmitEditing={startTimer}
              returnKeyType="go"
            />
            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={startTimer}
                disabled={starting}
                className={`flex-1 rounded-xl py-3 flex-row items-center justify-center ${
                  starting ? "bg-primary/60" : "bg-primary"
                }`}
              >
                <Play size={18} color="white" />
                <Text className="ml-2 text-base text-white font-semibold">
                  {starting ? "Starting…" : "Start"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setManualOpen(true)}
                className="rounded-xl py-3 px-4 border border-gray-200 flex-row items-center justify-center"
              >
                <Plus size={16} color="#1A1A1A" />
                <Text className="ml-1 text-sm text-gray-900 font-medium">
                  Add manual
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      {/* Summary */}
      {entries.length > 0 && (
        <View className="flex-row gap-3 mb-4">
          <View className="flex-1 bg-white rounded-xl px-4 py-3">
            <Text className="text-xs text-gray-400 uppercase tracking-wider">
              Billable
            </Text>
            <Text className="text-lg font-semibold text-gray-900">
              {formatHours(billableSecs)}
            </Text>
          </View>
          <View className="flex-1 bg-white rounded-xl px-4 py-3">
            <Text className="text-xs text-gray-400 uppercase tracking-wider">
              Earned
            </Text>
            <Text className="text-lg font-semibold text-primary">
              {symbol}
              {billableEarn.toFixed(2)}
            </Text>
          </View>
        </View>
      )}

      {/* Entries list */}
      {entries.length === 0 ? (
        <View className="bg-white rounded-2xl p-8 items-center">
          <Text className="text-sm text-gray-400 text-center">
            No time logged yet.{"\n"}
            Start the timer or tap "Add manual" to log time.
          </Text>
        </View>
      ) : (
        <FlatList
          data={entries.filter((e) => e.ended_at)}
          keyExtractor={(e) => e.id}
          renderItem={({ item, index }) => (
            <EntryRow
              entry={item}
              symbol={symbol}
              hourlyRate={item.hourly_rate ?? project.hourly_rate}
              showDateHeader={
                index === 0 ||
                dateGroup(item.started_at) !==
                  dateGroup(
                    entries.filter((e) => e.ended_at)[index - 1]?.started_at,
                  )
              }
              onEdit={() => setEditing(item)}
              onDelete={() => deleteEntry(item.id)}
              onToggleBillable={() => toggleBillable(item)}
            />
          )}
          scrollEnabled={false}
        />
      )}

      {/* Manual / edit modal */}
      <ManualEntryModal
        visible={manualOpen || !!editing}
        editing={editing}
        project={project}
        onClose={() => {
          setManualOpen(false);
          setEditing(null);
        }}
        onSaved={async () => {
          setManualOpen(false);
          setEditing(null);
          await load();
        }}
      />
    </View>
  );
}

function dateGroup(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function EntryRow({
  entry,
  symbol,
  hourlyRate,
  showDateHeader,
  onEdit,
  onDelete,
  onToggleBillable,
}: {
  entry: Entry;
  symbol: string;
  hourlyRate: number | null;
  showDateHeader: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggleBillable: () => void;
}) {
  const dur = entry.duration_seconds ?? 0;
  const earn = computeEarnings(dur, hourlyRate);
  const startTime = new Date(entry.started_at);
  const endTime = entry.ended_at ? new Date(entry.ended_at) : null;
  const timeRange = endTime
    ? `${startTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} – ${endTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : "";
  return (
    <View>
      {showDateHeader && (
        <Text className="text-xs uppercase tracking-wider text-gray-400 mt-3 mb-2 px-1">
          {dateGroup(entry.started_at)}
        </Text>
      )}
      <View className="bg-white rounded-2xl px-4 py-3 mb-2 flex-row items-center">
        <View className="flex-1">
          <Text className="text-base text-gray-900" numberOfLines={1}>
            {entry.description || "Untitled"}
          </Text>
          <Text className="text-xs text-gray-500 mt-0.5">
            {timeRange} · {formatHours(dur)}
            {hourlyRate && entry.billable ? ` · ${symbol}${earn.toFixed(2)}` : ""}
          </Text>
        </View>
        <TouchableOpacity
          onPress={onToggleBillable}
          disabled={!!entry.invoiced_in}
          className={`px-2 py-0.5 rounded-full mr-2 ${
            entry.invoiced_in
              ? "bg-primary/10"
              : entry.billable
                ? "bg-primary/10"
                : "bg-gray-100"
          }`}
        >
          <Text
            className={`text-xs font-medium ${
              entry.invoiced_in
                ? "text-primary"
                : entry.billable
                  ? "text-primary"
                  : "text-gray-500"
            }`}
          >
            {entry.invoiced_in
              ? "Invoiced"
              : entry.billable
                ? "Billable"
                : "Non-billable"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onEdit} className="p-1">
          <Edit3 size={14} color="#6B6B68" />
        </TouchableOpacity>
        {!entry.invoiced_in && (
          <TouchableOpacity onPress={onDelete} className="p-1 ml-1">
            <Trash2 size={14} color="#EF4444" />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function ManualEntryModal({
  visible,
  editing,
  project,
  onClose,
  onSaved,
}: {
  visible: boolean;
  editing: Entry | null;
  project: Project;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [description, setDescription] = useState("");
  const [durationInput, setDurationInput] = useState("");
  const [dateStr, setDateStr] = useState("");
  const [billable, setBillable] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) {
      setDescription(editing.description ?? "");
      const sec = editing.duration_seconds ?? 0;
      setDurationInput((sec / 3600).toFixed(2).replace(/\.0+$/, ""));
      setDateStr(new Date(editing.started_at).toISOString().slice(0, 10));
      setBillable(editing.billable);
    } else if (visible) {
      setDescription("");
      setDurationInput("");
      setDateStr(new Date().toISOString().slice(0, 10));
      setBillable(true);
    }
  }, [editing, visible]);

  async function handleSave() {
    const seconds = parseDurationInput(durationInput);
    if (!seconds || seconds <= 0) {
      Alert.alert(
        "Invalid duration",
        "Try '1.5', '1:30', or '1h30m' for 1 hour 30 minutes.",
      );
      return;
    }
    if (!dateStr) {
      Alert.alert("Date required", "Pick the date this time was worked.");
      return;
    }
    setSaving(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");

      // Anchor manual entries at 09:00 local on the chosen date so they sort
      // sensibly alongside timed entries.
      const startedAt = new Date(`${dateStr}T09:00:00`).toISOString();
      const endedAt = new Date(
        new Date(startedAt).getTime() + seconds * 1000,
      ).toISOString();

      const payload = {
        description: description.trim() || null,
        started_at: startedAt,
        ended_at: endedAt,
        billable,
        updated_at: new Date().toISOString(),
      };

      if (editing) {
        if (editing.invoiced_in) {
          Alert.alert(
            "Already invoiced",
            "This entry has been added to an invoice and can't be edited from here.",
          );
          setSaving(false);
          return;
        }
        const { error } = await supabase
          .from("time_entries")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("time_entries").insert({
          ...payload,
          user_id: user.id,
          project_id: project.id,
          hourly_rate: project.hourly_rate,
          currency: project.currency,
        });
        if (error) throw error;
      }
      await onSaved();
    } catch (e: any) {
      Alert.alert("Could not save", e?.message ?? "Unknown error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1 bg-black/40 justify-end"
      >
        <View className="bg-white rounded-t-3xl px-5 pt-4 pb-8">
          <View className="flex-row items-center mb-4">
            <Text className="text-lg font-semibold text-gray-900 flex-1">
              {editing ? "Edit time entry" : "Add time"}
            </Text>
            <TouchableOpacity onPress={onClose} className="p-1">
              <X size={22} color="#1A1A1A" />
            </TouchableOpacity>
          </View>

          <Text className="text-xs text-gray-500 mb-1">Description</Text>
          <TextInput
            className="bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
            placeholder="What did you work on?"
            value={description}
            onChangeText={setDescription}
            multiline
          />

          <Text className="text-xs text-gray-500 mb-1">
            Duration (e.g. "1.5" or "1:30" or "1h30m")
          </Text>
          <TextInput
            className="bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
            placeholder="1.5"
            value={durationInput}
            onChangeText={setDurationInput}
            autoCapitalize="none"
          />

          <Text className="text-xs text-gray-500 mb-1">Date</Text>
          <TextInput
            className="bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
            placeholder="YYYY-MM-DD"
            value={dateStr}
            onChangeText={setDateStr}
            autoCapitalize="none"
          />

          <TouchableOpacity
            onPress={() => setBillable(!billable)}
            className="flex-row items-center mb-4"
          >
            <View
              className={`w-5 h-5 rounded border mr-2 ${
                billable
                  ? "bg-primary border-primary"
                  : "bg-white border-gray-300"
              } items-center justify-center`}
            >
              {billable && <Text className="text-white text-xs">✓</Text>}
            </View>
            <Text className="text-sm text-gray-700">Billable</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleSave}
            disabled={saving}
            className={`rounded-xl py-4 items-center ${
              saving ? "bg-primary/60" : "bg-primary"
            }`}
          >
            <Text className="text-base text-white font-semibold">
              {saving ? "Saving…" : "Save entry"}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
