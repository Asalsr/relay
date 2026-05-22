import { useCallback, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Plus, ClipboardList, ChevronRight } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type FormRow = {
  id: string;
  title: string;
  description: string | null;
  is_published: boolean;
  created_at: string;
  response_count: number;
};

export default function FormsScreen() {
  const [rows, setRows] = useState<FormRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data: forms, error } = await supabase
      .from("forms")
      .select("id, title, description, is_published, created_at")
      .order("created_at", { ascending: false });
    if (error) {
      console.error("[FormsScreen] load failed", error);
      setRows([]);
      setLoading(false);
      return;
    }
    // Best-effort: tally responses per form in one extra query.
    const ids = (forms ?? []).map((f) => f.id);
    let counts: Record<string, number> = {};
    if (ids.length) {
      const { data: resp } = await supabase
        .from("form_responses")
        .select("form_id")
        .in("form_id", ids);
      for (const r of resp ?? []) {
        const k = (r as any).form_id as string;
        counts[k] = (counts[k] ?? 0) + 1;
      }
    }
    setRows(
      (forms ?? []).map((f) => ({
        ...(f as any),
        response_count: counts[(f as any).id] ?? 0,
      })) as FormRow[],
    );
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

  return (
    <View className="flex-1 bg-surface">
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          padding: 16,
          paddingTop: 12,
          paddingBottom: 96,
        }}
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
            <ClipboardList size={28} color="#9B9B97" />
            <Text className="text-sm text-gray-500 mt-3 text-center">
              No intake forms yet.{"\n"}Create one to collect briefs from new
              clients before kickoff.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => router.push(`/(app)/forms/${item.id}` as any)}
            className="bg-white rounded-2xl px-4 py-3 mb-2 flex-row items-center"
          >
            <View className="w-10 h-10 rounded-lg bg-primary/10 items-center justify-center mr-3">
              <ClipboardList size={18} color="#1D9E75" />
            </View>
            <View className="flex-1">
              <View className="flex-row items-center">
                <Text
                  className="text-base text-gray-900 flex-1"
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                {!item.is_published && (
                  <View
                    className="px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: "#6B6B6822" }}
                  >
                    <Text
                      className="text-xs font-medium"
                      style={{ color: "#6B6B68" }}
                    >
                      Draft
                    </Text>
                  </View>
                )}
              </View>
              <Text className="text-xs text-gray-500 mt-0.5">
                {item.response_count}{" "}
                {item.response_count === 1 ? "response" : "responses"}
              </Text>
            </View>
            <ChevronRight size={18} color="#9B9B97" />
          </TouchableOpacity>
        )}
      />

      <TouchableOpacity
        onPress={() => router.push("/(app)/forms/new" as any)}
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
