import { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { Send } from "lucide-react-native";
import { supabase } from "../lib/supabase";

export type Message = {
  id: string;
  project_id: string;
  sender_type: "freelancer" | "client";
  sender_name: string | null;
  content: string;
  is_read: boolean | null;
  created_at: string;
};

export default function MessagesThread({ projectId }: { projectId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [senderName, setSenderName] = useState<string>("You");
  const listRef = useRef<FlatList<Message>>(null);

  async function load() {
    const { data, error } = await supabase
      .from("messages")
      .select("id, project_id, sender_type, sender_name, content, is_read, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false });
    if (error) console.error("[MessagesThread] load failed", error);
    setMessages((data as Message[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled || !user) return;
      const { data } = await supabase
        .from("users")
        .select("full_name")
        .eq("id", user.id)
        .single();
      if (cancelled) return;
      setSenderName(data?.full_name || user.email?.split("@")[0] || "You");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`messages-${projectId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `project_id=eq.${projectId}`,
        },
        (payload) => {
          const m = payload.new as Message;
          setMessages((prev) => {
            if (prev.some((p) => p.id === m.id)) return prev;
            return [m, ...prev];
          });
          if (m.sender_type === "client" && !m.is_read) {
            supabase
              .from("messages")
              .update({ is_read: true })
              .eq("id", m.id)
              .then(({ error }) => {
                if (error) console.error("[MessagesThread] mark-read failed", error);
              });
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [projectId]);

  useEffect(() => {
    const unread = messages.filter(
      (m) => m.sender_type === "client" && !m.is_read,
    );
    if (unread.length === 0) return;
    supabase
      .from("messages")
      .update({ is_read: true })
      .in(
        "id",
        unread.map((m) => m.id),
      )
      .then(({ error }) => {
        if (error) console.error("[MessagesThread] bulk mark-read failed", error);
      });
  }, [messages.length]);

  async function handleSend() {
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setDraft("");
    const { error } = await supabase.from("messages").insert({
      project_id: projectId,
      sender_type: "freelancer",
      sender_name: senderName,
      content: text,
      is_read: false,
    });
    setSending(false);
    if (error) {
      Alert.alert("Could not send", error.message);
      setDraft(text);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
      className="flex-1"
    >
      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#1D9E75" />
        </View>
      ) : messages.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-base text-gray-500 text-center">
            {"No messages yet.\nSend one to start the conversation."}
          </Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          inverted
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
          renderItem={({ item, index }) => (
            <MessageBubble
              message={item}
              showSender={
                index === messages.length - 1 ||
                messages[index + 1]?.sender_type !== item.sender_type
              }
            />
          )}
        />
      )}

      <View className="px-3 py-2 bg-white border-t border-gray-100 flex-row items-end">
        <TextInput
          className="flex-1 bg-surface rounded-2xl px-4 py-2.5 text-base text-gray-900 border border-gray-100 mr-2"
          placeholder="Message your client"
          placeholderTextColor="#9B9B97"
          value={draft}
          onChangeText={setDraft}
          multiline
          style={{ maxHeight: 120 }}
        />
        <TouchableOpacity
          onPress={handleSend}
          disabled={sending || !draft.trim()}
          className={`w-10 h-10 rounded-full items-center justify-center ${
            sending || !draft.trim() ? "bg-gray-200" : "bg-primary"
          }`}
        >
          <Send size={18} color="white" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

function MessageBubble({
  message,
  showSender,
}: {
  message: Message;
  showSender: boolean;
}) {
  const isFreelancer = message.sender_type === "freelancer";
  return (
    <View
      className="mb-1"
      style={{ alignItems: isFreelancer ? "flex-end" : "flex-start" }}
    >
      {showSender && (
        <Text className="text-xs text-gray-400 mb-0.5 px-2">
          {message.sender_name ?? (isFreelancer ? "You" : "Client")}
        </Text>
      )}
      <View
        className={`px-3 py-2 rounded-2xl ${
          isFreelancer ? "bg-primary" : "bg-white border border-gray-100"
        }`}
        style={{ maxWidth: "85%" }}
      >
        <Text
          className={`text-base ${isFreelancer ? "text-white" : "text-gray-800"}`}
        >
          {message.content}
        </Text>
      </View>
      <Text className="text-xs text-gray-400 mt-0.5 px-2">
        {timeOfDay(message.created_at)}
      </Text>
    </View>
  );
}

function timeOfDay(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}
