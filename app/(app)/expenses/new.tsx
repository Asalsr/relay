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
  Image,
} from "react-native";
import { Stack, router } from "expo-router";
import { ChevronDown, Check, X, Upload, Trash2 } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../../../lib/supabase";
import DateField from "../../../components/DateField";

type Client = { id: string; name: string };
type Project = { id: string; title: string; client_id: string };

const CURRENCIES = ["EUR", "USD", "GBP", "SEK"];

const CATEGORIES = [
  "Software",
  "Hardware",
  "Travel",
  "Meals",
  "Office",
  "Marketing",
  "Education",
  "Subscriptions",
  "Other",
];

export default function NewExpenseScreen() {
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [category, setCategory] = useState<string | null>(null);
  const [expenseDate, setExpenseDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [billable, setBillable] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");

  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      supabase.from("clients").select("id, name").order("name"),
      supabase
        .from("projects")
        .select("id, title, client_id")
        .order("created_at", { ascending: false }),
    ]).then(([c, p]) => {
      setClients((c.data as Client[]) ?? []);
      setProjects((p.data as Project[]) ?? []);
      setLoadingMeta(false);
    });
  }, []);

  const selectedClient = clients.find((c) => c.id === clientId) ?? null;
  const selectedProject = projects.find((p) => p.id === projectId) ?? null;
  const projectsForClient = clientId
    ? projects.filter((p) => p.client_id === clientId)
    : projects;

  async function pickReceipt() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "Permission needed",
        "Allow photo access to upload a receipt.",
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await uploadReceipt(asset.uri, asset.mimeType ?? "image/jpeg", asset.fileName ?? null);
  }

  async function uploadReceipt(
    uri: string,
    mimeType: string,
    fileName: string | null,
  ) {
    setUploadingReceipt(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");

      const ext =
        (fileName && fileName.includes(".")
          ? fileName.split(".").pop()
          : null) ||
        (mimeType.split("/")[1] ?? "jpg");
      const cleanExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${user.id}/expenses/${Date.now()}.${cleanExt}`;

      const response = await fetch(uri);
      const blob = await response.blob();
      const { error: uploadErr } = await supabase.storage
        .from("project-files")
        .upload(path, blob, { contentType: mimeType, upsert: true });
      if (uploadErr) throw uploadErr;

      const { data: urlData } = supabase.storage
        .from("project-files")
        .getPublicUrl(path);

      // Clean up previous receipt
      if (receiptPath && receiptPath !== path) {
        supabase.storage
          .from("project-files")
          .remove([receiptPath])
          .catch(() => {});
      }

      setReceiptUrl(urlData.publicUrl);
      setReceiptPath(path);
    } catch (e: any) {
      Alert.alert("Could not upload receipt", e?.message ?? "Unknown error");
    } finally {
      setUploadingReceipt(false);
    }
  }

  async function handleSave() {
    if (!description.trim()) {
      Alert.alert("Description required", "What was this expense for?");
      return;
    }
    const amt = parseFloat(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      Alert.alert("Amount invalid", "Please enter a positive amount.");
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

    const { error } = await supabase.from("expenses").insert({
      user_id: user.id,
      description: description.trim(),
      amount: amt,
      currency,
      category,
      expense_date: expenseDate,
      billable,
      client_id: clientId,
      project_id: projectId,
      notes: notes.trim() || null,
      receipt_url: receiptUrl,
      receipt_storage_path: receiptPath,
    });
    setSaving(false);
    if (error) {
      Alert.alert("Could not save", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/expenses" as any);
  }

  if (loadingMeta) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  const symbol = currencySymbol(currency);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <Stack.Screen options={{ title: "New expense" }} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        <Field label="What was it?" required>
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="e.g. Figma yearly subscription"
            value={description}
            onChangeText={setDescription}
            autoFocus
          />
        </Field>

        <View className="flex-row gap-3">
          <View className="flex-[2]">
            <Field label="Amount" required>
              <TextInput
                className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
                placeholder="0.00"
                value={amount}
                onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ""))}
                keyboardType="decimal-pad"
              />
            </Field>
          </View>
          <View className="flex-1">
            <Field label="Currency">
              <View className="flex-row flex-wrap gap-1">
                {CURRENCIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setCurrency(c)}
                    className={`px-2.5 py-2 rounded-lg ${
                      currency === c
                        ? "bg-primary"
                        : "bg-white border border-gray-100"
                    }`}
                  >
                    <Text
                      className={`text-xs font-medium ${
                        currency === c ? "text-white" : "text-gray-700"
                      }`}
                    >
                      {c}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </Field>
          </View>
        </View>

        <Field label="Date">
          <DateField value={expenseDate} onChange={setExpenseDate} />
        </Field>

        <Field label="Category">
          <TouchableOpacity
            onPress={() => setCategoryPickerOpen(true)}
            className="bg-white rounded-xl px-4 py-3 border border-gray-100 flex-row items-center justify-between"
          >
            <Text
              className={`text-base ${category ? "text-gray-900" : "text-gray-400"}`}
            >
              {category ?? "Pick a category"}
            </Text>
            <ChevronDown size={18} color="#9B9B97" />
          </TouchableOpacity>
        </Field>

        <Field label="Receipt">
          <View className="flex-row items-center">
            <View className="w-20 h-20 rounded-xl bg-surface border border-gray-100 items-center justify-center mr-3 overflow-hidden">
              {receiptUrl ? (
                <Image
                  source={{ uri: receiptUrl }}
                  style={{ width: 80, height: 80 }}
                  resizeMode="cover"
                />
              ) : (
                <Upload size={24} color="#9B9B97" />
              )}
            </View>
            <View className="flex-1 flex-row gap-2">
              <TouchableOpacity
                onPress={pickReceipt}
                disabled={uploadingReceipt}
                className={`flex-1 rounded-xl px-3 py-2 flex-row items-center justify-center ${
                  uploadingReceipt ? "bg-primary/60" : "bg-primary"
                }`}
              >
                {uploadingReceipt ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text className="text-sm text-white font-medium">
                    {receiptUrl ? "Replace" : "Upload receipt"}
                  </Text>
                )}
              </TouchableOpacity>
              {receiptUrl && (
                <TouchableOpacity
                  onPress={() => {
                    if (receiptPath) {
                      supabase.storage
                        .from("project-files")
                        .remove([receiptPath])
                        .catch(() => {});
                    }
                    setReceiptUrl(null);
                    setReceiptPath(null);
                  }}
                  className="rounded-xl px-3 py-2 border border-gray-200"
                >
                  <Trash2 size={16} color="#EF4444" />
                </TouchableOpacity>
              )}
            </View>
          </View>
        </Field>

        <TouchableOpacity
          onPress={() => setBillable(!billable)}
          className="flex-row items-center mb-4 px-1"
        >
          <View
            className={`w-5 h-5 rounded border mr-2 items-center justify-center ${
              billable ? "bg-primary border-primary" : "bg-white border-gray-300"
            }`}
          >
            {billable && <Check size={14} color="white" />}
          </View>
          <Text className="text-sm text-gray-700">
            Billable — bill this back to a client
          </Text>
        </TouchableOpacity>

        {billable && (
          <>
            <Field label="Client">
              <TouchableOpacity
                onPress={() => setClientPickerOpen(true)}
                className="bg-white rounded-xl px-4 py-3 border border-gray-100 flex-row items-center justify-between"
              >
                <Text
                  className={`text-base ${selectedClient ? "text-gray-900" : "text-gray-400"}`}
                >
                  {selectedClient?.name ?? "Pick a client"}
                </Text>
                <ChevronDown size={18} color="#9B9B97" />
              </TouchableOpacity>
            </Field>

            {clientId && projectsForClient.length > 0 && (
              <Field label="Project">
                <TouchableOpacity
                  onPress={() => setProjectPickerOpen(true)}
                  className="bg-white rounded-xl px-4 py-3 border border-gray-100 flex-row items-center justify-between"
                >
                  <Text
                    className={`text-base ${selectedProject ? "text-gray-900" : "text-gray-400"}`}
                  >
                    {selectedProject?.title ?? "Optional"}
                  </Text>
                  <ChevronDown size={18} color="#9B9B97" />
                </TouchableOpacity>
              </Field>
            )}
          </>
        )}

        <Field label="Notes">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Anything to remember (optional)"
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={2}
            style={{ minHeight: 60, textAlignVertical: "top" }}
          />
        </Field>

        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          className={`rounded-xl py-4 items-center mt-2 ${
            saving ? "bg-primary/60" : "bg-primary"
          }`}
        >
          <Text className="text-base text-white font-semibold">
            {saving ? "Saving…" : `Save expense${amount ? ` (${symbol}${parseFloat(amount).toFixed(2)})` : ""}`}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <PickerModal
        visible={clientPickerOpen}
        title="Pick a client"
        items={clients.map((c) => ({ id: c.id, label: c.name }))}
        selectedId={clientId}
        onClose={() => setClientPickerOpen(false)}
        onSelect={(id) => {
          setClientId(id);
          setProjectId(null);
          setClientPickerOpen(false);
        }}
      />
      <PickerModal
        visible={projectPickerOpen}
        title="Pick a project"
        items={projectsForClient.map((p) => ({ id: p.id, label: p.title }))}
        selectedId={projectId}
        clearable
        onClose={() => setProjectPickerOpen(false)}
        onSelect={(id) => {
          setProjectId(id);
          setProjectPickerOpen(false);
        }}
      />
      <PickerModal
        visible={categoryPickerOpen}
        title="Pick a category"
        items={CATEGORIES.map((c) => ({ id: c, label: c }))}
        selectedId={category}
        clearable
        onClose={() => setCategoryPickerOpen(false)}
        onSelect={(id) => {
          setCategory(id);
          setCategoryPickerOpen(false);
        }}
      />
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View className="mb-3">
      <Text className="text-sm font-medium text-gray-700 mb-2">
        {label}
        {required && <Text className="text-red-500"> *</Text>}
      </Text>
      {children}
    </View>
  );
}

function PickerModal({
  visible,
  title,
  items,
  selectedId,
  clearable,
  onClose,
  onSelect,
}: {
  visible: boolean;
  title: string;
  items: { id: string; label: string }[];
  selectedId: string | null;
  clearable?: boolean;
  onClose: () => void;
  onSelect: (id: string | null) => void;
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-surface">
        <View className="px-4 py-3 flex-row items-center border-b border-gray-100 bg-white">
          <Text className="text-lg font-semibold text-gray-900 flex-1">
            {title}
          </Text>
          <TouchableOpacity onPress={onClose}>
            <X size={22} color="#1A1A1A" />
          </TouchableOpacity>
        </View>
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          ListHeaderComponent={
            clearable ? (
              <TouchableOpacity
                onPress={() => onSelect(null)}
                className="px-4 py-3 bg-white border-b border-gray-100"
              >
                <Text className="text-base text-gray-500">(None)</Text>
              </TouchableOpacity>
            ) : null
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => onSelect(item.id)}
              className="px-4 py-3 flex-row items-center bg-white border-b border-gray-100"
            >
              <Text className="text-base text-gray-900 flex-1">
                {item.label}
              </Text>
              {selectedId === item.id && <Check size={18} color="#1D9E75" />}
            </TouchableOpacity>
          )}
        />
      </View>
    </Modal>
  );
}

function currencySymbol(code: string): string {
  switch (code.toUpperCase()) {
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
