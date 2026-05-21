import { useCallback, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Sparkles } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type PendingSummary = {
  id: string;
  content: string;
  created_at: string;
  projects: { id: string; title: string } | null;
};

export default function PendingSummariesScreen() {
  const [items, setItems] = useState<PendingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("updates")
      .select("id, content, created_at, projects(id, title)")
      .eq("type", "ai_summary")
      .eq("is_client_visible", false)
      .order("created_at", { ascending: false });
    if (error) console.error("[PendingSummaries] load failed", error);
    setItems((data as unknown as PendingSummary[]) ?? []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (items.length === 0) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Sparkles size={32} color="#1D9E75" />
        <Text className="text-base font-medium text-gray-900 mt-3 mb-1">
          You're all caught up
        </Text>
        <Text className="text-sm text-gray-500 text-center">
          AI summaries land here every Sunday. Review and approve them to share
          with your clients.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-surface"
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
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
      {items.map((s) => (
        <TouchableOpacity
          key={s.id}
          onPress={() => router.push(`/(app)/summaries/${s.id}`)}
          className="bg-white rounded-2xl px-4 py-3 mb-2"
        >
          <View className="flex-row items-center mb-2">
            <Sparkles size={14} color="#1D9E75" />
            <Text className="text-xs text-primary font-medium ml-1">
              {s.projects?.title ?? "Project"}
            </Text>
            <Text className="text-xs text-gray-400 ml-auto">
              {new Date(s.created_at).toLocaleDateString()}
            </Text>
          </View>
          <Text className="text-sm text-gray-800" numberOfLines={3}>
            {s.content}
          </Text>
          <Text className="text-xs text-primary font-medium mt-2">
            Review →
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}
