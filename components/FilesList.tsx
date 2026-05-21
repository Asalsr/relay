import { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Image,
  Alert,
} from "react-native";
import {
  FileText,
  Image as ImageIcon,
  FileVideo,
  FileAudio,
  FileArchive,
  Paperclip,
  Plus,
  Trash2,
} from "lucide-react-native";
import { supabase } from "../lib/supabase";

export type ProjectFile = {
  id: string;
  name: string;
  storage_path: string;
  public_url: string;
  size_bytes: number | null;
  mime_type: string | null;
  created_at: string;
  update_id: string | null;
};

export default function FilesList({
  projectId,
  onUploadPress,
}: {
  projectId: string;
  onUploadPress: () => void;
}) {
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    const { data, error } = await supabase
      .from("files")
      .select("id, name, storage_path, public_url, size_bytes, mime_type, created_at, update_id")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false });
    if (error) console.error("[FilesList] load failed", error);
    setFiles((data as ProjectFile[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`files-${projectId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "files",
          filter: `project_id=eq.${projectId}`,
        },
        (payload) => {
          const newFile = payload.new as ProjectFile;
          setFiles((prev) => {
            if (prev.some((f) => f.id === newFile.id)) return prev;
            return [newFile, ...prev];
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "files",
          filter: `project_id=eq.${projectId}`,
        },
        (payload) => {
          const old = payload.old as { id: string };
          setFiles((prev) => prev.filter((f) => f.id !== old.id));
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [projectId]);

  async function handleDelete(file: ProjectFile) {
    const confirmed =
      typeof window !== "undefined" && typeof window.confirm === "function"
        ? window.confirm(`Delete "${file.name}"? This cannot be undone.`)
        : true;
    if (!confirmed) return;
    const { error: storageErr } = await supabase.storage
      .from("project-files")
      .remove([file.storage_path]);
    if (storageErr) {
      Alert.alert("Could not delete file", storageErr.message);
      return;
    }
    const { error: dbErr } = await supabase.from("files").delete().eq("id", file.id);
    if (dbErr) {
      Alert.alert("Could not delete file", dbErr.message);
    }
  }

  return (
    <View className="flex-1">
      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#1D9E75" />
        </View>
      ) : files.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-base text-gray-500 text-center">
            No files yet.{"\n"}Tap the + button to upload one.
          </Text>
        </View>
      ) : (
        <ScrollView
          className="flex-1"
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
        >
          {files.map((f) => (
            <FileRow key={f.id} file={f} onDelete={() => handleDelete(f)} />
          ))}
        </ScrollView>
      )}

      <TouchableOpacity
        onPress={onUploadPress}
        className="absolute bottom-6 right-6 bg-primary w-14 h-14 rounded-full items-center justify-center shadow-lg"
        style={{ elevation: 4 }}
      >
        <Plus size={26} color="white" />
      </TouchableOpacity>
    </View>
  );
}

function FileRow({
  file,
  onDelete,
}: {
  file: ProjectFile;
  onDelete: () => void;
}) {
  const isImage = (file.mime_type ?? "").startsWith("image/");
  return (
    <View className="bg-white rounded-2xl mb-2 overflow-hidden">
      <TouchableOpacity
        onPress={() => Linking.openURL(file.public_url)}
        className="flex-row items-center p-3"
      >
        <View className="w-12 h-12 rounded-lg bg-surface items-center justify-center mr-3 overflow-hidden">
          {isImage ? (
            <Image
              source={{ uri: file.public_url }}
              style={{ width: 48, height: 48 }}
              resizeMode="cover"
            />
          ) : (
            <FileTypeIcon mime={file.mime_type} />
          )}
        </View>
        <View className="flex-1">
          <Text
            className="text-base font-medium text-gray-900"
            numberOfLines={1}
          >
            {file.name}
          </Text>
          <Text className="text-xs text-gray-500 mt-0.5">
            {formatSize(file.size_bytes)} · {relativeDate(file.created_at)}
          </Text>
        </View>
        <TouchableOpacity onPress={onDelete} className="p-2">
          <Trash2 size={16} color="#9B9B97" />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
}

function FileTypeIcon({ mime }: { mime: string | null }) {
  const m = mime ?? "";
  if (m.startsWith("image/")) return <ImageIcon size={22} color="#1D9E75" />;
  if (m.startsWith("video/")) return <FileVideo size={22} color="#1D9E75" />;
  if (m.startsWith("audio/")) return <FileAudio size={22} color="#1D9E75" />;
  if (
    m.includes("zip") ||
    m.includes("compressed") ||
    m.includes("tar") ||
    m.includes("gzip")
  )
    return <FileArchive size={22} color="#1D9E75" />;
  if (m === "application/pdf" || m.includes("text") || m.includes("document"))
    return <FileText size={22} color="#1D9E75" />;
  return <Paperclip size={22} color="#1D9E75" />;
}

function formatSize(bytes: number | null): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function relativeDate(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  if (days < 1) return "today";
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}
