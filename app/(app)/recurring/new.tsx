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
import { Stack, router } from "expo-router";
import { ChevronDown, Check, Plus, X } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import DateField from "../../../components/DateField";

type Client = { id: string; name: string; company: string | null };
type Project = { id: string; title: string; client_id: string };
type LineItem = {
  key: string;
  description: string;
  quantity: string;
  unit_price: string;
};

const FREQUENCIES: {
  key: "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
  label: string;
}[] = [
  { key: "weekly", label: "Weekly" },
  { key: "biweekly", label: "Every 2 weeks" },
  { key: "monthly", label: "Monthly" },
  { key: "quarterly", label: "Quarterly" },
  { key: "yearly", label: "Yearly" },
];

const CURRENCIES = ["EUR", "USD", "GBP", "SEK"];

export default function NewRecurringScreen() {
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);

  const [name, setName] = useState("");
  const [clientId, setClientId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [frequency, setFrequency] =
    useState<(typeof FREQUENCIES)[number]["key"]>("monthly");
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [dueDays, setDueDays] = useState("14");
  const [currency, setCurrency] = useState("EUR");
  const [taxRate, setTaxRate] = useState("");
  const [notes, setNotes] = useState("");
  const [lineItems, setLineItems] = useState<LineItem[]>([
    {
      key: String(Math.random()),
      description: "",
      quantity: "1",
      unit_price: "",
    },
  ]);

  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      supabase.from("clients").select("id, name, company").order("name"),
      supabase
        .from("projects")
        .select("id, title, client_id")
        .order("created_at", { ascending: false }),
    ]).then(([clientsRes, projectsRes]) => {
      setClients((clientsRes.data as Client[]) ?? []);
      setProjects((projectsRes.data as Project[]) ?? []);
      setLoadingClients(false);
    });
  }, []);

  const selectedClient = clients.find((c) => c.id === clientId) ?? null;
  const selectedProject = projects.find((p) => p.id === projectId) ?? null;
  const projectsForClient = projects.filter((p) => p.client_id === clientId);

  function addLine() {
    setLineItems((prev) => [
      ...prev,
      {
        key: String(Math.random()),
        description: "",
        quantity: "1",
        unit_price: "",
      },
    ]);
  }
  function removeLine(key: string) {
    setLineItems((prev) =>
      prev.length === 1 ? prev : prev.filter((li) => li.key !== key),
    );
  }
  function updateLine(key: string, field: keyof LineItem, value: string) {
    setLineItems((prev) =>
      prev.map((li) => (li.key === key ? { ...li, [field]: value } : li)),
    );
  }

  async function handleSave() {
    if (!clientId) {
      Alert.alert("Client required", "Please select a client.");
      return;
    }
    const cleaned = lineItems
      .map((li) => ({
        description: li.description.trim(),
        quantity: parseFloat(li.quantity) || 0,
        unit_price: parseFloat(li.unit_price) || 0,
      }))
      .filter((li) => li.description && li.quantity > 0);
    if (cleaned.length === 0) {
      Alert.alert(
        "Add at least one line",
        "Each line needs a description and a positive quantity.",
      );
      return;
    }
    if (!startDate) {
      Alert.alert("Start date required", "When should the first invoice go out?");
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

    const nextRunAt = new Date(`${startDate}T08:00:00Z`).toISOString();

    const { error } = await supabase.from("recurring_invoices").insert({
      user_id: user.id,
      client_id: clientId,
      project_id: projectId,
      name: name.trim() || null,
      line_items: cleaned,
      tax_rate: parseFloat(taxRate) || 0,
      currency,
      notes: notes.trim() || null,
      frequency,
      start_date: startDate,
      due_days_after_issue: parseInt(dueDays, 10) || 14,
      next_run_at: nextRunAt,
      status: "active",
    });
    setSaving(false);
    if (error) {
      Alert.alert("Could not save", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/recurring" as any);
  }

  if (loadingClients) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (clients.length === 0) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-700 text-center mb-4">
          You need to add a client first.
        </Text>
        <TouchableOpacity
          onPress={() => router.replace("/(app)/clients/new")}
          className="bg-primary rounded-xl px-5 py-3"
        >
          <Text className="text-white font-semibold">Add client</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const symbol = currencySymbol(currency);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <Stack.Screen options={{ title: "New recurring invoice" }} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        <Field label="Name (optional)">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="e.g. Monthly retainer"
            value={name}
            onChangeText={setName}
          />
        </Field>

        <Field label="Client" required>
          <TouchableOpacity
            onPress={() => setClientPickerOpen(true)}
            className="bg-white rounded-xl px-4 py-3 border border-gray-100 flex-row items-center justify-between"
          >
            <Text
              className={`text-base ${selectedClient ? "text-gray-900" : "text-gray-400"}`}
            >
              {selectedClient
                ? selectedClient.name +
                  (selectedClient.company ? ` · ${selectedClient.company}` : "")
                : "Choose a client"}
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

        <Field label="Frequency" required>
          <View className="flex-row flex-wrap gap-2">
            {FREQUENCIES.map((f) => (
              <TouchableOpacity
                key={f.key}
                onPress={() => setFrequency(f.key)}
                className={`px-3 py-2 rounded-xl border ${
                  frequency === f.key
                    ? "bg-primary border-primary"
                    : "bg-white border-gray-100"
                }`}
              >
                <Text
                  className={`text-sm font-medium ${
                    frequency === f.key ? "text-white" : "text-gray-700"
                  }`}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </Field>

        <Field label="First invoice date" required>
          <DateField value={startDate} onChange={setStartDate} />
        </Field>

        <Field label="Due N days after each invoice">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="14"
            value={dueDays}
            onChangeText={(v) => setDueDays(v.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
          />
        </Field>

        <Field label="Currency">
          <View className="flex-row gap-2 flex-wrap">
            {CURRENCIES.map((c) => (
              <TouchableOpacity
                key={c}
                onPress={() => setCurrency(c)}
                className={`px-3 py-2 rounded-xl border ${
                  currency === c
                    ? "bg-primary border-primary"
                    : "bg-white border-gray-100"
                }`}
              >
                <Text
                  className={`text-sm font-medium ${
                    currency === c ? "text-white" : "text-gray-700"
                  }`}
                >
                  {c}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </Field>

        <Text className="text-sm font-medium text-gray-700 mb-2 mt-2">
          Line items
        </Text>
        {lineItems.map((li, i) => (
          <View
            key={li.key}
            className="bg-white rounded-xl p-3 mb-2 border border-gray-100"
          >
            <View className="flex-row items-center mb-2">
              <Text className="text-xs text-gray-400 flex-1">
                Item {i + 1}
              </Text>
              {lineItems.length > 1 && (
                <TouchableOpacity onPress={() => removeLine(li.key)}>
                  <X size={16} color="#EF4444" />
                </TouchableOpacity>
              )}
            </View>
            <TextInput
              className="bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100 mb-2"
              placeholder="Description"
              value={li.description}
              onChangeText={(v) => updateLine(li.key, "description", v)}
              multiline
            />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Text className="text-xs text-gray-500 mb-1">Qty</Text>
                <TextInput
                  className="bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100"
                  placeholder="1"
                  keyboardType="decimal-pad"
                  value={li.quantity}
                  onChangeText={(v) =>
                    updateLine(li.key, "quantity", v.replace(/[^0-9.]/g, ""))
                  }
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs text-gray-500 mb-1">
                  Unit price ({symbol})
                </Text>
                <TextInput
                  className="bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100"
                  placeholder="0"
                  keyboardType="decimal-pad"
                  value={li.unit_price}
                  onChangeText={(v) =>
                    updateLine(li.key, "unit_price", v.replace(/[^0-9.]/g, ""))
                  }
                />
              </View>
            </View>
          </View>
        ))}
        <TouchableOpacity
          onPress={addLine}
          className="bg-white border border-dashed border-gray-300 rounded-xl py-3 mb-4 flex-row items-center justify-center"
        >
          <Plus size={16} color="#1D9E75" />
          <Text className="ml-1 text-sm text-primary font-medium">
            Add line
          </Text>
        </TouchableOpacity>

        <Field label="Tax rate (%)">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="0"
            keyboardType="decimal-pad"
            value={taxRate}
            onChangeText={(t) => setTaxRate(t.replace(/[^0-9.]/g, ""))}
          />
        </Field>

        <Field label="Notes">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Visible on every generated invoice"
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={3}
            style={{ minHeight: 80, textAlignVertical: "top" }}
          />
        </Field>

        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          className={`rounded-xl py-4 items-center mt-2 ${
            saving ? "bg-primary/60" : "bg-primary"
          }`}
        >
          <Text className="text-white font-semibold text-base">
            {saving ? "Saving…" : "Start recurring"}
          </Text>
        </TouchableOpacity>
        <Text className="text-xs text-gray-400 text-center mt-2 mb-2">
          Drafts will appear in your Invoices tab on each cycle. You review
          and send them — nothing is auto-charged.
        </Text>
      </ScrollView>

      {/* Client picker */}
      <Modal
        visible={clientPickerOpen}
        animationType="slide"
        onRequestClose={() => setClientPickerOpen(false)}
      >
        <View className="flex-1 bg-surface">
          <View className="px-4 py-3 flex-row items-center border-b border-gray-100 bg-white">
            <Text className="text-lg font-semibold text-gray-900 flex-1">
              Choose a client
            </Text>
            <TouchableOpacity onPress={() => setClientPickerOpen(false)}>
              <X size={22} color="#1A1A1A" />
            </TouchableOpacity>
          </View>
          <FlatList
            data={clients}
            keyExtractor={(c) => c.id}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => {
                  setClientId(item.id);
                  setProjectId(null);
                  setClientPickerOpen(false);
                }}
                className="px-4 py-3 flex-row items-center bg-white border-b border-gray-100"
              >
                <View className="flex-1">
                  <Text className="text-base text-gray-900">{item.name}</Text>
                  {item.company && (
                    <Text className="text-xs text-gray-500 mt-0.5">
                      {item.company}
                    </Text>
                  )}
                </View>
                {clientId === item.id && <Check size={18} color="#1D9E75" />}
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>

      {/* Project picker */}
      <Modal
        visible={projectPickerOpen}
        animationType="slide"
        onRequestClose={() => setProjectPickerOpen(false)}
      >
        <View className="flex-1 bg-surface">
          <View className="px-4 py-3 flex-row items-center border-b border-gray-100 bg-white">
            <Text className="text-lg font-semibold text-gray-900 flex-1">
              Choose a project
            </Text>
            <TouchableOpacity onPress={() => setProjectPickerOpen(false)}>
              <X size={22} color="#1A1A1A" />
            </TouchableOpacity>
          </View>
          <FlatList
            data={projectsForClient}
            keyExtractor={(p) => p.id}
            ListHeaderComponent={
              <TouchableOpacity
                onPress={() => {
                  setProjectId(null);
                  setProjectPickerOpen(false);
                }}
                className="px-4 py-3 bg-white border-b border-gray-100"
              >
                <Text className="text-base text-gray-500">(No project)</Text>
              </TouchableOpacity>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => {
                  setProjectId(item.id);
                  setProjectPickerOpen(false);
                }}
                className="px-4 py-3 flex-row items-center bg-white border-b border-gray-100"
              >
                <Text className="text-base text-gray-900 flex-1">
                  {item.title}
                </Text>
                {projectId === item.id && <Check size={18} color="#1D9E75" />}
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>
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
