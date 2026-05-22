import { useCallback, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  Platform,
} from "react-native";
import {
  Stack,
  router,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import {
  Send,
  Copy,
  Trash2,
  Download,
  Pencil,
  ExternalLink,
  CheckCircle2,
  XCircle,
} from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { apiUrl } from "../../../lib/api";
import { copyToClipboard } from "../../../lib/clipboard";
import { parseContractBody, type ContractBlock, type TextRun } from "../../../lib/contracts";

type Contract = {
  id: string;
  title: string;
  body_markdown: string;
  status: "draft" | "sent" | "signed" | "declined" | "expired";
  share_token: string | null;
  expires_at: string | null;
  freelancer_signed_at: string | null;
  freelancer_signed_name: string | null;
  client_signed_at: string | null;
  client_signed_name: string | null;
  client_signed_ip: string | null;
  client_signed_user_agent: string | null;
  declined_at: string | null;
  declined_reason: string | null;
  created_at: string;
  client_id: string;
  clients: {
    id: string;
    name: string;
    avatar_color: string | null;
  } | null;
};

export default function ContractDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [contract, setContract] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from("contracts")
      .select(
        "id, title, body_markdown, status, share_token, expires_at, freelancer_signed_at, freelancer_signed_name, client_signed_at, client_signed_name, client_signed_ip, client_signed_user_agent, declined_at, declined_reason, created_at, client_id, clients(id, name, avatar_color)",
      )
      .eq("id", id)
      .single();
    if (error) console.error("[contract detail] load failed", error);
    setContract((data as unknown as Contract) ?? null);
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function crossAlert(title: string, message: string) {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  }

  async function handleSend() {
    if (!contract) return;
    setBusy(true);
    const { error } = await supabase
      .from("contracts")
      .update({
        status: "sent",
        updated_at: new Date().toISOString(),
      })
      .eq("id", contract.id);
    setBusy(false);
    if (error) {
      crossAlert("Could not send", error.message);
      return;
    }
    crossAlert(
      "Contract sent",
      "Share the signing link below. The client signs with their typed name and we capture an audit trail (IP + timestamp).",
    );
    await load();
  }

  async function handleCopySignLink() {
    if (!contract?.share_token) return;
    const url = apiUrl(`/contracts/sign/${contract.share_token}`);
    const ok = await copyToClipboard(url);
    if (ok) Alert.alert("Copied", "Signing link copied to clipboard.");
    else Alert.alert("Signing link", url);
  }

  async function handleDownloadPdf() {
    if (!contract) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const url = apiUrl(
      `/api/contracts/${contract.id}/pdf?userId=${encodeURIComponent(user.id)}`,
    );
    Linking.openURL(url).catch(() =>
      Alert.alert("Could not open PDF", "Please try again."),
    );
  }

  async function handleDelete() {
    if (!contract) return;
    const confirmed =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.confirm(
            `Delete "${contract.title}"? This cannot be undone.`,
          )
        : true;
    if (!confirmed) return;
    const { error } = await supabase
      .from("contracts")
      .delete()
      .eq("id", contract.id);
    if (error) {
      Alert.alert("Could not delete", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/contracts" as any);
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }
  if (!contract) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-500 text-center">
          Contract not found.
        </Text>
      </View>
    );
  }

  const blocks = parseContractBody(contract.body_markdown);

  return (
    <>
      <Stack.Screen options={{ title: contract.title }} />
      <ScrollView
        className="flex-1 bg-surface"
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
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        <View className="bg-white px-5 pt-6 pb-5 border-b border-gray-100">
          <View className="flex-row items-start justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-xl font-semibold text-gray-900">
                {contract.title}
              </Text>
              <Text className="text-sm text-gray-500 mt-1">
                Between you and{" "}
                <Text className="text-primary font-medium">
                  {contract.clients?.name ?? "—"}
                </Text>
              </Text>
            </View>
            <StatusBadge status={contract.status} />
          </View>
        </View>

        {contract.status === "signed" && (
          <View className="mx-4 mt-4 bg-primary/10 border border-primary/30 rounded-2xl px-4 py-3 flex-row items-start">
            <CheckCircle2 size={18} color="#1D9E75" />
            <View className="ml-2 flex-1">
              <Text className="text-sm font-semibold text-gray-900">
                Signed by {contract.client_signed_name}
              </Text>
              <Text className="text-xs text-gray-600 mt-0.5">
                {new Date(contract.client_signed_at!).toLocaleString()}
                {contract.client_signed_ip
                  ? ` · IP ${contract.client_signed_ip}`
                  : ""}
              </Text>
            </View>
          </View>
        )}

        {contract.status === "declined" && (
          <View className="mx-4 mt-4 bg-red-50 border border-red-200 rounded-2xl px-4 py-3 flex-row items-start">
            <XCircle size={18} color="#E24B4A" />
            <View className="ml-2 flex-1">
              <Text className="text-sm font-semibold text-red-900">
                Declined by {contract.clients?.name ?? "the client"}
              </Text>
              <Text className="text-xs text-red-900/80 mt-0.5">
                {contract.declined_at
                  ? new Date(contract.declined_at).toLocaleString()
                  : ""}
              </Text>
              {contract.declined_reason && (
                <Text className="text-xs text-red-900/80 mt-1">
                  Reason: {contract.declined_reason}
                </Text>
              )}
            </View>
          </View>
        )}

        <View className="mx-4 bg-white rounded-2xl px-5 py-4 mt-4 mb-4">
          {blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </View>

        {(contract.status === "sent" || contract.status === "draft") &&
          contract.share_token && (
            <View className="mx-4 mb-3 bg-white rounded-2xl px-4 py-3">
              <Text className="text-xs text-gray-400 uppercase tracking-wider mb-2">
                Signing link
              </Text>
              <Text className="text-sm text-primary mb-3" numberOfLines={1}>
                {apiUrl(`/contracts/sign/${contract.share_token}`)}
              </Text>
              <View className="flex-row gap-2">
                <TouchableOpacity
                  onPress={handleCopySignLink}
                  className="flex-1 bg-primary rounded-xl py-2.5 flex-row items-center justify-center"
                >
                  <Copy size={14} color="white" />
                  <Text className="text-white text-sm font-medium ml-1.5">
                    Copy link
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    Linking.openURL(
                      apiUrl(`/contracts/sign/${contract.share_token!}`),
                    )
                  }
                  className="flex-1 border border-primary rounded-xl py-2.5 flex-row items-center justify-center"
                >
                  <ExternalLink size={14} color="#1D9E75" />
                  <Text className="text-primary text-sm font-medium ml-1.5">
                    Open
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

        <TouchableOpacity
          onPress={handleDownloadPdf}
          className="mx-4 mb-3 rounded-2xl bg-white border border-gray-200 py-4 flex-row items-center justify-center"
        >
          <Download size={18} color="#1A1A1A" />
          <Text className="ml-2 text-base text-gray-900 font-semibold">
            Download PDF
          </Text>
        </TouchableOpacity>

        {contract.status === "draft" && (
          <>
            <TouchableOpacity
              onPress={handleSend}
              disabled={busy}
              className={`mx-4 mb-3 rounded-2xl py-4 flex-row items-center justify-center ${
                busy ? "bg-primary/60" : "bg-primary"
              }`}
            >
              {busy ? (
                <ActivityIndicator color="white" />
              ) : (
                <>
                  <Send size={18} color="white" />
                  <Text className="ml-2 text-base text-white font-semibold">
                    Send for signature
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </>
        )}

        {contract.status !== "signed" && (
          <TouchableOpacity
            onPress={handleDelete}
            className="mx-4 mb-12 rounded-2xl bg-white py-4 flex-row items-center justify-center"
          >
            <Trash2 size={18} color="#EF4444" />
            <Text className="ml-2 text-base text-red-500 font-medium">
              Delete contract
            </Text>
          </TouchableOpacity>
        )}

        {contract.status === "signed" && (
          <Text className="text-xs text-gray-400 text-center px-4 mb-12">
            Signed contracts are locked and cannot be edited or deleted.
          </Text>
        )}
      </ScrollView>
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "signed"
      ? "#1D9E75"
      : status === "declined" || status === "expired"
        ? "#E24B4A"
        : status === "draft"
          ? "#6B6B68"
          : "#EF9F27";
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

function RunsView({ runs }: { runs: TextRun[] }) {
  return (
    <Text className="text-[15px] text-gray-800" style={{ lineHeight: 22 }}>
      {runs.map((r, i) => (
        <Text
          key={i}
          style={
            r.bold
              ? { fontWeight: "600", color: "#1A1A1A" }
              : r.italic
                ? { fontStyle: "italic" }
                : undefined
          }
        >
          {r.text}
        </Text>
      ))}
    </Text>
  );
}

function Block({ block }: { block: ContractBlock }) {
  switch (block.kind) {
    case "h1":
      return (
        <Text className="text-xl font-bold text-gray-900 mt-4 mb-2">
          {block.text}
        </Text>
      );
    case "h2":
      return (
        <Text className="text-base font-semibold text-gray-900 mt-3 mb-1.5">
          {block.text}
        </Text>
      );
    case "h3":
      return (
        <Text className="text-sm font-semibold text-gray-900 mt-2 mb-1">
          {block.text}
        </Text>
      );
    case "p":
      return (
        <View className="mb-3">
          <RunsView runs={block.runs} />
        </View>
      );
    case "li":
      return (
        <View className="flex-row mb-1.5 pl-2">
          <Text className="text-gray-500 w-3">• </Text>
          <View className="flex-1">
            <RunsView runs={block.runs} />
          </View>
        </View>
      );
  }
}
