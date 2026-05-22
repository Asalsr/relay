import { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Linking,
} from "react-native";
import { Eye, EyeOff, Paperclip } from "lucide-react-native";
import { supabase } from "../lib/supabase";

export type UpdateFile = {
  id: string;
  name: string;
  public_url: string;
  mime_type: string | null;
};

export type Update = {
  id: string;
  content: string;
  created_at: string;
  type: string;
  is_client_visible: boolean;
  files: UpdateFile[];
};

export default function UpdateFeed({ projectId }: { projectId: string }) {
  const [updates, setUpdates] = useState<Update[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    const { data, error } = await supabase
      .from("updates")
      .select("id, content, created_at, type, is_client_visible, files(id, name, public_url, mime_type)")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false });
    if (error) console.error("[UpdateFeed] load failed", error);
    setUpdates((data as unknown as Update[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`updates-${projectId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "updates",
          filter: `project_id=eq.${projectId}`,
        },
        async (payload) => {
          const newUpdate = payload.new as Omit<Update, "files">;
          // Fetch any files attached to this new update so the feed row is complete.
          const { data: files } = await supabase
            .from("files")
            .select("id, name, public_url, mime_type")
            .eq("update_id", newUpdate.id);
          setUpdates((prev) => {
            if (prev.some((u) => u.id === newUpdate.id)) return prev;
            return [
              { ...newUpdate, files: (files as UpdateFile[]) ?? [] },
              ...prev,
            ];
          });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [projectId]);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (updates.length === 0) {
    return (
      <View className="flex-1 items-center justify-center px-8">
        <Text className="text-base text-gray-500 text-center">
          {"No updates yet.\nTap the pencil to post your first one."}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1"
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
      {updates.map((u) => (
        <UpdateRow key={u.id} update={u} />
      ))}
    </ScrollView>
  );
}

function UpdateRow({ update }: { update: Update }) {
  return (
    <View className="bg-white rounded-2xl px-4 py-3 mb-2">
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-xs text-gray-400">{relativeTime(update.created_at)}</Text>
        <View className="flex-row items-center">
          {update.is_client_visible ? (
            <>
              <Eye size={12} color="#1D9E75" />
              <Text className="text-xs text-primary font-medium ml-1">
                Visible to client
              </Text>
            </>
          ) : (
            <>
              <EyeOff size={12} color="#9B9B97" />
              <Text className="text-xs text-gray-400 font-medium ml-1">
                Private note
              </Text>
            </>
          )}
        </View>
      </View>
      <Text className="text-base text-gray-800">{update.content}</Text>
      {update.files?.length > 0 && (
        <View className="mt-3 pt-3 border-t border-gray-100">
          {update.files.map((f) => (
            <TouchableOpacity
              key={f.id}
              onPress={() => Linking.openURL(f.public_url)}
              className="flex-row items-center mb-1"
            >
              <Paperclip size={14} color="#1D9E75" />
              <Text className="text-sm text-primary ml-2 flex-1" numberOfLines={1}>
                {f.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}
