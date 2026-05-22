import { useEffect, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Modal,
  FlatList,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { ChevronDown, Check } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import DateField from "../../../components/DateField";

type Client = { id: string; name: string; company: string | null };

export default function NewProposalScreen() {
  const { clientId: preselectedClientId } = useLocalSearchParams<{
    clientId?: string;
  }>();

  const [clients, setClients] = useState<Client[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [clientId, setClientId] = useState<string | null>(
    preselectedClientId ?? null,
  );
  const [title, setTitle] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase
      .from("clients")
      .select("id, name, company")
      .order("name")
      .then(({ data }) => {
        setClients((data as Client[]) ?? []);
        setLoadingClients(false);
      });
  }, []);

  const selectedClient = clients.find((c) => c.id === clientId) ?? null;

  async function handleCreate() {
    if (!clientId) {
      Alert.alert("Pick a client", "Choose who this proposal is for.");
      return;
    }
    if (!title.trim()) {
      Alert.alert("Title required", "Give the proposal a short title.");
      return;
    }
    setSaving(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSaving(false);
      Alert.alert("Not signed in", "Please sign in again.");
      return;
    }
    const { data, error } = await supabase
      .from("proposals")
      .insert({
        user_id: user.id,
        client_id: clientId,
        title: title.trim(),
        valid_until: validUntil || null,
        sections: [
          {
            id: cryptoRandomId(),
            type: "text",
            heading: "Overview",
            body: "",
          },
          {
            id: cryptoRandomId(),
            type: "pricing",
            heading: "Choose a package",
            options: [
              {
                id: cryptoRandomId(),
                name: "Standard",
                price: "",
                currency: "EUR",
                description: "",
              },
            ],
          },
        ],
      })
      .select("id")
      .single();
    setSaving(false);
    if (error || !data) {
      Alert.alert("Could not create proposal", error?.message ?? "Try again.");
      return;
    }
    router.replace(`/(app)/proposals/${data.id}` as any);
  }

  if (loadingClients) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
          Client
        </Text>
        <TouchableOpacity
          onPress={() => setClientPickerOpen(true)}
          className="bg-white rounded-2xl px-4 py-4 mb-4 flex-row items-center"
        >
          <Text
            className={`flex-1 text-base ${
              selectedClient ? "text-gray-900" : "text-gray-400"
            }`}
          >
            {selectedClient
              ? selectedClient.company
                ? `${selectedClient.name} · ${selectedClient.company}`
                : selectedClient.name
              : "Choose a client"}
          </Text>
          <ChevronDown size={18} color="#9B9B97" />
        </TouchableOpacity>

        <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
          Title
        </Text>
        <View className="bg-white rounded-2xl px-4 py-3 mb-4">
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Brand refresh — Q3 2026"
            placeholderTextColor="#9B9B97"
            className="text-base text-gray-900"
          />
        </View>

        <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
          Valid until (optional)
        </Text>
        <View className="bg-white rounded-2xl px-4 py-3 mb-6">
          <DateField value={validUntil} onChange={setValidUntil} />
        </View>

        <TouchableOpacity
          onPress={handleCreate}
          disabled={saving}
          className={`rounded-2xl py-4 items-center ${
            saving ? "bg-primary/60" : "bg-primary"
          }`}
        >
          {saving ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className="text-white text-base font-semibold">
              Create draft
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={clientPickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setClientPickerOpen(false)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View className="bg-surface rounded-t-3xl max-h-[70%] pb-6">
            <Text className="text-base font-semibold text-gray-900 px-5 pt-5 pb-3">
              Select client
            </Text>
            <FlatList
              data={clients}
              keyExtractor={(c) => c.id}
              ItemSeparatorComponent={() => (
                <View className="h-px bg-gray-100 mx-5" />
              )}
              ListEmptyComponent={
                <Text className="text-sm text-gray-500 px-5 py-4">
                  No clients yet. Add one first.
                </Text>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => {
                    setClientId(item.id);
                    setClientPickerOpen(false);
                  }}
                  className="px-5 py-3 flex-row items-center"
                >
                  <Text className="flex-1 text-base text-gray-900">
                    {item.company ? `${item.name} · ${item.company}` : item.name}
                  </Text>
                  {clientId === item.id && (
                    <Check size={18} color="#1D9E75" />
                  )}
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function cryptoRandomId(): string {
  // Browser/RN: prefer crypto.randomUUID if available.
  const g: any = globalThis;
  if (g?.crypto?.randomUUID) return g.crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2, 10)}`;
}
