import { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { CheckCircle2, XCircle, Download } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { apiUrl } from "../../../lib/api";
import { parseContractBody, type ContractBlock, type TextRun } from "../../../lib/contracts";

type Contract = {
  id: string;
  title: string;
  body_markdown: string;
  status: string;
  share_token: string;
  expires_at: string | null;
  freelancer_signed_name: string | null;
  client_signed_name: string | null;
  client_signed_at: string | null;
  declined_at: string | null;
  declined_reason: string | null;
  created_at: string;
  users: {
    business_name: string | null;
    full_name: string | null;
    email: string | null;
  } | null;
  clients: { name: string } | null;
};

export default function ContractSignScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [contract, setContract] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(true);
  const [typedName, setTypedName] = useState("");
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"signed" | "declined" | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    // Public read via share_token — we use the RLS-bypassing rest endpoint
    // through a tiny anon-friendly select. The contracts table has RLS that
    // restricts to auth.uid()=user_id, so direct SELECT won't work for
    // anonymous clients. We expose a portal-shape API instead.
    try {
      const res = await fetch(apiUrl(`/api/contracts/by-token/${token}`));
      if (!res.ok) {
        setContract(null);
      } else {
        const data = await res.json();
        setContract(data);
        if (data.client_signed_name) setTypedName(data.client_signed_name);
      }
    } catch (e) {
      console.warn("[contract sign] load failed", e);
    }
    setLoading(false);
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(decision: "sign" | "decline") {
    if (!contract || !token) return;
    if (decision === "sign" && !typedName.trim()) {
      Alert.alert(
        "Type your name to sign",
        "Please type your full name in the signature box.",
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(
        apiUrl(`/api/contracts/${contract.id}/sign`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            decision,
            name: typedName.trim(),
            reason: reason.trim() || undefined,
          }),
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        Alert.alert("Could not submit", body?.error ?? "Unknown error");
        return;
      }
      setDone(decision === "sign" ? "signed" : "declined");
      await load();
    } catch (e: any) {
      Alert.alert("Could not submit", e?.message ?? "Network error");
    } finally {
      setBusy(false);
    }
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
          This signing link is invalid or has expired.
        </Text>
      </View>
    );
  }

  const businessName =
    contract.users?.business_name ||
    contract.users?.full_name ||
    contract.users?.email?.split("@")[0] ||
    "Your freelancer";
  const blocks = parseContractBody(contract.body_markdown);
  const isFinal =
    contract.status === "signed" ||
    contract.status === "declined" ||
    contract.status === "expired";

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View className="bg-primary px-5 pt-12 pb-6">
          <Text className="text-xs uppercase tracking-wider text-white/70">
            Contract for signature
          </Text>
          <Text className="text-2xl font-semibold text-white mt-1">
            {contract.title}
          </Text>
          <Text className="text-sm text-white/80 mt-1">
            Between {businessName} and {contract.clients?.name ?? "you"}
          </Text>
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
              </Text>
            </View>
          </View>
        )}

        {contract.status === "declined" && (
          <View className="mx-4 mt-4 bg-red-50 border border-red-200 rounded-2xl px-4 py-3 flex-row items-start">
            <XCircle size={18} color="#E24B4A" />
            <View className="ml-2 flex-1">
              <Text className="text-sm font-semibold text-red-900">
                You declined this contract
              </Text>
              {contract.declined_at && (
                <Text className="text-xs text-red-900/80 mt-0.5">
                  {new Date(contract.declined_at).toLocaleString()}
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

        <View className="mx-4 mb-3">
          <TouchableOpacity
            onPress={() =>
              Linking.openURL(
                apiUrl(`/api/contracts/${contract.id}/pdf?token=${token}`),
              )
            }
            className="rounded-2xl bg-white border border-gray-200 py-3 flex-row items-center justify-center"
          >
            <Download size={16} color="#1A1A1A" />
            <Text className="ml-2 text-sm text-gray-900 font-medium">
              Download as PDF
            </Text>
          </TouchableOpacity>
        </View>

        {!isFinal && !done && (
          <View className="mx-4 bg-white rounded-2xl px-4 py-4">
            <Text className="text-xs uppercase tracking-wider text-gray-400 mb-2">
              Sign by typing your full name
            </Text>
            <TextInput
              className="bg-surface rounded-xl px-4 py-3 text-lg text-gray-900 border border-gray-100 mb-1"
              placeholder="Your full name"
              value={typedName}
              onChangeText={setTypedName}
              autoCapitalize="words"
              autoCorrect={false}
            />
            <Text className="text-xs text-gray-500 mb-3">
              By typing your name and tapping Sign, you agree to be legally
              bound by this contract. Your IP address and the timestamp are
              recorded as an audit trail.
            </Text>

            <TouchableOpacity
              onPress={() => submit("sign")}
              disabled={busy || !typedName.trim()}
              className={`rounded-xl py-4 items-center ${
                busy || !typedName.trim() ? "bg-primary/40" : "bg-primary"
              }`}
            >
              <Text className="text-base text-white font-semibold">
                {busy ? "Submitting…" : "Sign contract"}
              </Text>
            </TouchableOpacity>

            <View className="h-px bg-gray-100 my-4" />

            {!declining ? (
              <TouchableOpacity
                onPress={() => setDeclining(true)}
                className="items-center"
              >
                <Text className="text-sm text-red-500 font-medium">
                  Decline this contract
                </Text>
              </TouchableOpacity>
            ) : (
              <>
                <Text className="text-xs text-gray-500 mb-2">
                  Optional — let your freelancer know why
                </Text>
                <TextInput
                  className="bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
                  placeholder="Reason (optional)"
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  style={{ minHeight: 80, textAlignVertical: "top" }}
                />
                <View className="flex-row gap-2">
                  <TouchableOpacity
                    onPress={() => {
                      setDeclining(false);
                      setReason("");
                    }}
                    className="flex-1 border border-gray-200 rounded-xl py-3 items-center"
                  >
                    <Text className="text-sm text-gray-700 font-medium">
                      Cancel
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => submit("decline")}
                    disabled={busy}
                    className={`flex-1 rounded-xl py-3 items-center ${
                      busy ? "bg-red-300" : "bg-red-500"
                    }`}
                  >
                    <Text className="text-sm text-white font-semibold">
                      {busy ? "Declining…" : "Decline"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        )}

        <Text className="text-xs text-gray-400 text-center mt-6 px-5">
          Powered by Relay · Electronically signed and binding
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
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
