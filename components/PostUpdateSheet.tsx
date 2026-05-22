import { useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
  Switch,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { Paperclip, X } from "lucide-react-native";
import { supabase } from "../lib/supabase";
import { apiUrl } from "../lib/api";

type PickedFile = {
  uri: string;
  name: string;
  mimeType: string | null;
  size: number | null;
};

export default function PostUpdateSheet({
  projectId,
  visible,
  onClose,
  onPosted,
}: {
  projectId: string;
  visible: boolean;
  onClose: () => void;
  onPosted?: () => void;
}) {
  const [content, setContent] = useState("");
  const [file, setFile] = useState<PickedFile | null>(null);
  const [visibleToClient, setVisibleToClient] = useState(true);
  const [posting, setPosting] = useState(false);

  function reset() {
    setContent("");
    setFile(null);
    setVisibleToClient(true);
  }

  async function pickFile() {
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    setFile({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? null,
      size: asset.size ?? null,
    });
  }

  async function handlePost() {
    if (!content.trim() && !file) {
      Alert.alert("Empty update", "Type something or attach a file.");
      return;
    }
    setPosting(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        Alert.alert("Not signed in", "Please sign in again.");
        return;
      }

      const { data: updateRow, error: updateErr } = await supabase
        .from("updates")
        .insert({
          project_id: projectId,
          user_id: user.id,
          content: content.trim(),
          type: file ? "file" : "manual",
          is_client_visible: visibleToClient,
        })
        .select("id")
        .single();
      if (updateErr) throw updateErr;

      if (file) {
        const ext = file.name.includes(".")
          ? file.name.split(".").pop()
          : "bin";
        const cleanName = `${Date.now()}.${ext}`;
        const storagePath = `${user.id}/${projectId}/${cleanName}`;

        const blob = await fetchAsBlob(file.uri);
        const { error: uploadErr } = await supabase.storage
          .from("project-files")
          .upload(storagePath, blob, {
            contentType: file.mimeType ?? "application/octet-stream",
            upsert: false,
          });
        if (uploadErr) throw uploadErr;

        const { data: urlData } = supabase.storage
          .from("project-files")
          .getPublicUrl(storagePath);

        const { error: fileErr } = await supabase.from("files").insert({
          project_id: projectId,
          update_id: updateRow.id,
          user_id: user.id,
          name: file.name,
          storage_path: storagePath,
          public_url: urlData.publicUrl,
          size_bytes: file.size ?? 0,
          mime_type: file.mimeType,
        });
        if (fileErr) throw fileErr;
      }

      // Fire-and-forget: notify the client by email if this update is visible
      // to them. Best-effort — a notification failure shouldn't block the post.
      if (visibleToClient) {
        notifyClientOfUpdate(projectId, updateRow.id).catch((e) =>
          console.warn("[post-update] notify failed", e),
        );
      }

      reset();
      onPosted?.();
      onClose();
    } catch (e: any) {
      Alert.alert("Could not post", e?.message ?? "Unknown error");
    } finally {
      setPosting(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={onClose}
          className="flex-1 bg-black/40 justify-end"
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            className="bg-white rounded-t-3xl px-4 pt-3 pb-6"
          >
            <View className="items-center mb-3">
              <View className="w-10 h-1.5 rounded-full bg-gray-200" />
            </View>
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-lg font-semibold text-gray-900">
                Post update
              </Text>
              <TouchableOpacity onPress={onClose} className="p-1">
                <X size={20} color="#6B6B68" />
              </TouchableOpacity>
            </View>

            <TextInput
              className="bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
              placeholder="What did you ship today?"
              placeholderTextColor="#9B9B97"
              multiline
              numberOfLines={4}
              value={content}
              onChangeText={setContent}
              style={{ minHeight: 100, textAlignVertical: "top" }}
              autoFocus
            />

            {file ? (
              <View className="bg-surface rounded-xl px-3 py-2 mb-3 flex-row items-center">
                <Paperclip size={16} color="#1D9E75" />
                <Text
                  className="ml-2 flex-1 text-sm text-gray-800"
                  numberOfLines={1}
                >
                  {file.name}
                </Text>
                <TouchableOpacity
                  onPress={() => setFile(null)}
                  className="p-1"
                >
                  <X size={16} color="#6B6B68" />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                onPress={pickFile}
                className="flex-row items-center mb-3 px-2 py-2 rounded-xl"
              >
                <Paperclip size={16} color="#1D9E75" />
                <Text className="ml-2 text-sm text-primary font-medium">
                  Attach file
                </Text>
              </TouchableOpacity>
            )}

            <View className="flex-row items-center justify-between mb-4 px-1">
              <Text className="text-sm text-gray-700">Visible to client</Text>
              <Switch
                value={visibleToClient}
                onValueChange={setVisibleToClient}
                trackColor={{ true: "#1D9E75", false: "#E5E7EB" }}
                thumbColor="#FFFFFF"
              />
            </View>

            <TouchableOpacity
              onPress={handlePost}
              disabled={posting}
              className={`rounded-xl py-3.5 items-center ${
                posting ? "bg-primary/60" : "bg-primary"
              }`}
            >
              {posting ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text className="text-white font-semibold text-base">Post</Text>
              )}
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
}

async function fetchAsBlob(uri: string): Promise<Blob> {
  const response = await fetch(uri);
  return response.blob();
}

async function notifyClientOfUpdate(
  projectId: string,
  updateId: string,
): Promise<void> {
  const { data: project } = await supabase
    .from("projects")
    .select("client_id")
    .eq("id", projectId)
    .single();
  if (!project?.client_id) return;
  await fetch(apiUrl("/api/notify-client"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId: project.client_id,
      kind: "new_update",
      refId: updateId,
    }),
  });
}
