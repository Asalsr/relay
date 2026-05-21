import { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Send, Trash2, Sparkles } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type SummaryRow = {
  id: string;
  content: string;
  created_at: string;
  project_id: string;
  is_client_visible: boolean;
  type: string;
  projects: { id: string; title: string } | null;
};

type SourceUpdate = {
  id: string;
  content: string;
  created_at: string;
};

export default function ReviewSummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<SummaryRow | null>(null);
  const [sources, setSources] = useState<SourceUpdate[]>([]);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from("updates")
      .select("id, content, created_at, project_id, is_client_visible, type, projects(id, title)")
      .eq("id", id)
      .single();
    if (error || !data) {
      setLoading(false);
      return;
    }
    setSummary(data as unknown as SummaryRow);
    setContent((data as unknown as SummaryRow).content);

    const oneWeekAgo = new Date(
      new Date((data as unknown as SummaryRow).created_at).getTime() -
        7 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const cutoff = (data as unknown as SummaryRow).created_at;
    const { data: src } = await supabase
      .from("updates")
      .select("id, content, created_at")
      .eq("project_id", (data as unknown as SummaryRow).project_id)
      .eq("type", "manual")
      .gte("created_at", oneWeekAgo)
      .lte("created_at", cutoff)
      .order("created_at", { ascending: true });
    setSources((src as SourceUpdate[]) ?? []);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function approve() {
    if (!summary) return;
    if (!content.trim()) {
      Alert.alert("Empty", "Write something before sending.");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("updates")
      .update({
        content: content.trim(),
        is_client_visible: true,
      })
      .eq("id", summary.id);
    setBusy(false);
    if (error) {
      Alert.alert("Could not send", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/summaries");
  }

  async function discard() {
    if (!summary) return;
    const confirmed =
      typeof window !== "undefined" && typeof window.confirm === "function"
        ? window.confirm("Discard this AI summary? You can regenerate later.")
        : true;
    if (!confirmed) return;
    setBusy(true);
    const { error } = await supabase
      .from("updates")
      .delete()
      .eq("id", summary.id);
    setBusy(false);
    if (error) {
      Alert.alert("Could not discard", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/summaries");
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }
  if (!summary) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-500 text-center">
          Summary not found.
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <View className="bg-white rounded-2xl px-4 py-3 mb-3 flex-row items-center">
          <Sparkles size={16} color="#1D9E75" />
          <Text className="text-sm text-primary font-medium ml-2">
            AI summary for {summary.projects?.title ?? "this project"}
          </Text>
        </View>

        <Text className="text-sm font-medium text-gray-700 mb-2">
          Edit and send to client
        </Text>
        <TextInput
          className="bg-white rounded-2xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-4"
          multiline
          numberOfLines={6}
          value={content}
          onChangeText={setContent}
          style={{ minHeight: 140, textAlignVertical: "top" }}
        />

        <TouchableOpacity
          onPress={approve}
          disabled={busy}
          className={`rounded-2xl py-4 flex-row items-center justify-center ${
            busy ? "bg-primary/60" : "bg-primary"
          }`}
        >
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <>
              <Send size={16} color="white" />
              <Text className="ml-2 text-base text-white font-semibold">
                Approve & send
              </Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={discard}
          disabled={busy}
          className="rounded-2xl bg-white py-4 mt-2 flex-row items-center justify-center"
        >
          <Trash2 size={16} color="#EF4444" />
          <Text className="ml-2 text-base text-red-500 font-medium">
            Discard
          </Text>
        </TouchableOpacity>

        {sources.length > 0 && (
          <View className="mt-8">
            <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
              Source updates ({sources.length})
            </Text>
            <View className="bg-white rounded-2xl overflow-hidden">
              {sources.map((s, i) => (
                <View
                  key={s.id}
                  className={`px-4 py-3 ${i < sources.length - 1 ? "border-b border-gray-100" : ""}`}
                >
                  <Text className="text-xs text-gray-400 mb-1">
                    {new Date(s.created_at).toLocaleDateString()}
                  </Text>
                  <Text className="text-sm text-gray-700">{s.content}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
