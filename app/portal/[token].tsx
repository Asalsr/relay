import { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  ActivityIndicator,
  TouchableOpacity,
  TextInput,
  Linking,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  FileText,
  Paperclip,
  ExternalLink,
  Send,
  Eye,
} from "lucide-react-native";
import { apiUrl } from "../../lib/api";

type PortalUpdate = {
  id: string;
  project_id: string;
  content: string;
  type: string;
  created_at: string;
};
type PortalFile = {
  id: string;
  project_id: string;
  update_id: string | null;
  name: string;
  public_url: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
};
type PortalInvoice = {
  id: string;
  project_id: string;
  invoice_number: string | null;
  total: number;
  currency: string;
  status: string;
  due_date: string | null;
  stripe_payment_link_url: string | null;
};
type PortalMessage = {
  id: string;
  project_id: string;
  sender_type: "freelancer" | "client";
  sender_name: string | null;
  content: string;
  created_at: string;
};
type PortalProject = {
  id: string;
  title: string;
  status: string;
  description: string | null;
  budget: number | null;
  currency: string | null;
  start_date: string | null;
  end_date: string | null;
  updates: PortalUpdate[];
  files: PortalFile[];
  invoices: PortalInvoice[];
  messages: PortalMessage[];
};
type PortalData = {
  client: {
    id: string;
    name: string;
    company: string | null;
    email: string | null;
    avatar_color: string | null;
  };
  projects: PortalProject[];
};

export default function PortalScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(
        apiUrl(`/api/portal?token=${encodeURIComponent(token)}`),
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || "Could not load your portal.");
        setData(null);
      } else {
        const json = (await res.json()) as PortalData;
        setData(json);
        setError(null);
      }
    } catch (e: any) {
      setError(e?.message || "Network error");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  // Mark freelancer messages as read once the page loads with data.
  useEffect(() => {
    if (!data || !token) return;
    for (const p of data.projects) {
      fetch(apiUrl("/api/portal/message"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, projectId: p.id }),
      }).catch(() => {});
    }
  }, [data, token]);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (error || !data) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-500 text-center">
          {error || "Portal not found."}
        </Text>
      </View>
    );
  }

  const color = data.client.avatar_color || "#1D9E75";

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        <View
          className="px-5 pt-10 pb-6"
          style={{ backgroundColor: `${color}11` }}
        >
          <View
            className="w-14 h-14 rounded-full items-center justify-center mb-3"
            style={{ backgroundColor: color }}
          >
            <Text className="text-white text-xl font-semibold">
              {data.client.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text className="text-2xl font-semibold text-gray-900">
            Hi, {data.client.name}
          </Text>
          <Text className="text-sm text-gray-500 mt-1">
            Here's the latest from your projects.
          </Text>
        </View>

        {data.projects.length === 0 ? (
          <View className="px-5 py-12">
            <Text className="text-base text-gray-500 text-center">
              No projects yet.
            </Text>
          </View>
        ) : (
          data.projects.map((p) => (
            <ProjectSection key={p.id} project={p} token={token} onSent={load} />
          ))
        )}

        <Text className="text-xs text-gray-400 text-center mt-8 px-5">
          Powered by Relay
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ProjectSection({
  project,
  token,
  onSent,
}: {
  project: PortalProject;
  token: string;
  onSent: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    try {
      const res = await fetch(apiUrl("/api/portal/message"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          projectId: project.id,
          content: text,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      setDraft("");
      onSent();
    } catch (e: any) {
      Alert.alert("Could not send", e?.message || "Network error");
    } finally {
      setSending(false);
    }
  }

  return (
    <View className="mt-6">
      <View className="px-5 mb-3 flex-row items-center justify-between">
        <Text className="text-lg font-semibold text-gray-900">
          {project.title}
        </Text>
        <StatusBadge status={project.status} />
      </View>

      {project.description && (
        <View className="mx-5 mb-4 bg-white rounded-2xl px-4 py-3">
          <Text className="text-sm text-gray-700">{project.description}</Text>
        </View>
      )}

      <Section title="Updates">
        {project.updates.length === 0 ? (
          <EmptyText text="No updates yet." />
        ) : (
          project.updates.map((u) => (
            <View key={u.id} className="bg-white rounded-2xl px-4 py-3 mb-2">
              <Text className="text-xs text-gray-400 mb-1">
                {formatDate(u.created_at)}
              </Text>
              <Text className="text-base text-gray-800">{u.content}</Text>
              {project.files
                .filter((f) => f.update_id === u.id)
                .map((f) => (
                  <FileLink key={f.id} file={f} />
                ))}
            </View>
          ))
        )}
      </Section>

      {project.files.some((f) => !f.update_id) && (
        <Section title="Files">
          <View className="bg-white rounded-2xl overflow-hidden">
            {project.files
              .filter((f) => !f.update_id)
              .map((f, i, arr) => (
                <View key={f.id}>
                  <StandaloneFileRow file={f} />
                  {i < arr.length - 1 && (
                    <View className="h-px bg-gray-100 ml-4" />
                  )}
                </View>
              ))}
          </View>
        </Section>
      )}

      {project.invoices.length > 0 && (
        <Section title="Invoices">
          <View className="bg-white rounded-2xl overflow-hidden">
            {project.invoices.map((inv, i, arr) => (
              <View key={inv.id}>
                <InvoiceRow invoice={inv} />
                {i < arr.length - 1 && (
                  <View className="h-px bg-gray-100 ml-4" />
                )}
              </View>
            ))}
          </View>
        </Section>
      )}

      <Section title="Messages">
        {project.messages.length === 0 ? (
          <EmptyText text="No messages yet." />
        ) : (
          <View>
            {project.messages.map((m) => (
              <PortalMessageBubble key={m.id} message={m} />
            ))}
          </View>
        )}
        <View className="flex-row items-end mt-3">
          <TextInput
            className="flex-1 bg-white rounded-2xl px-4 py-2.5 text-base text-gray-900 border border-gray-100 mr-2"
            placeholder="Send a message"
            placeholderTextColor="#9B9B97"
            value={draft}
            onChangeText={setDraft}
            multiline
            style={{ maxHeight: 120 }}
          />
          <TouchableOpacity
            onPress={send}
            disabled={sending || !draft.trim()}
            className={`w-10 h-10 rounded-full items-center justify-center ${
              sending || !draft.trim() ? "bg-gray-200" : "bg-primary"
            }`}
          >
            <Send size={18} color="white" />
          </TouchableOpacity>
        </View>
      </Section>
    </View>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View className="px-5 mt-2 mb-2">
      <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
        {title}
      </Text>
      {children}
    </View>
  );
}

function EmptyText({ text }: { text: string }) {
  return (
    <View className="bg-white rounded-2xl px-4 py-4">
      <Text className="text-sm text-gray-400 text-center">{text}</Text>
    </View>
  );
}

function FileLink({ file }: { file: PortalFile }) {
  return (
    <TouchableOpacity
      onPress={() => Linking.openURL(file.public_url)}
      className="flex-row items-center mt-2 pt-2 border-t border-gray-100"
    >
      <Paperclip size={14} color="#1D9E75" />
      <Text
        className="text-sm text-primary ml-2 flex-1"
        numberOfLines={1}
      >
        {file.name}
      </Text>
    </TouchableOpacity>
  );
}

function StandaloneFileRow({ file }: { file: PortalFile }) {
  const isImage = (file.mime_type ?? "").startsWith("image/");
  return (
    <TouchableOpacity
      onPress={() => Linking.openURL(file.public_url)}
      className="flex-row items-center p-3"
    >
      <View className="w-10 h-10 rounded-lg bg-surface items-center justify-center mr-3 overflow-hidden">
        {isImage ? (
          <Image
            source={{ uri: file.public_url }}
            style={{ width: 40, height: 40 }}
            resizeMode="cover"
          />
        ) : (
          <Paperclip size={18} color="#1D9E75" />
        )}
      </View>
      <View className="flex-1">
        <Text className="text-sm font-medium text-gray-900" numberOfLines={1}>
          {file.name}
        </Text>
        <Text className="text-xs text-gray-500 mt-0.5">
          {formatDate(file.created_at)}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function InvoiceRow({ invoice }: { invoice: PortalInvoice }) {
  const symbol = currencySymbol(invoice.currency);
  return (
    <TouchableOpacity
      onPress={() =>
        invoice.stripe_payment_link_url
          ? Linking.openURL(invoice.stripe_payment_link_url)
          : null
      }
      disabled={!invoice.stripe_payment_link_url}
      className="flex-row items-center p-3"
    >
      <View className="w-10 h-10 rounded-lg bg-surface items-center justify-center mr-3">
        <FileText size={18} color="#1D9E75" />
      </View>
      <View className="flex-1">
        <Text className="text-sm font-medium text-gray-900">
          {invoice.invoice_number ?? "Invoice"}
        </Text>
        <Text className="text-xs text-gray-500 mt-0.5">
          {symbol}
          {Number(invoice.total).toFixed(2)} · {invoice.status}
          {invoice.due_date ? ` · due ${invoice.due_date}` : ""}
        </Text>
      </View>
      {invoice.stripe_payment_link_url && (
        <ExternalLink size={16} color="#1D9E75" />
      )}
    </TouchableOpacity>
  );
}

function PortalMessageBubble({ message }: { message: PortalMessage }) {
  const isClient = message.sender_type === "client";
  return (
    <View
      className="mb-2"
      style={{ alignItems: isClient ? "flex-end" : "flex-start" }}
    >
      <Text className="text-xs text-gray-400 mb-0.5 px-2">
        {message.sender_name ?? (isClient ? "You" : "")}
      </Text>
      <View
        className={`px-3 py-2 rounded-2xl ${
          isClient ? "bg-primary" : "bg-white border border-gray-100"
        }`}
        style={{ maxWidth: "85%" }}
      >
        <Text
          className={`text-base ${isClient ? "text-white" : "text-gray-800"}`}
        >
          {message.content}
        </Text>
      </View>
      <Text className="text-xs text-gray-400 mt-0.5 px-2">
        {formatDate(message.created_at)}
      </Text>
    </View>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "active"
      ? "#1D9E75"
      : status === "paused"
        ? "#F59E0B"
        : status === "completed"
          ? "#3B82F6"
          : "#9B9B97";
  return (
    <View
      className="px-2 py-0.5 rounded-full"
      style={{ backgroundColor: `${color}22` }}
    >
      <Text className="text-xs font-medium capitalize" style={{ color }}>
        {status}
      </Text>
    </View>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function currencySymbol(code: string | null): string {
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
