import { useCallback, useEffect, useState } from "react";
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
type Template = {
  id: string;
  name: string;
  description: string | null;
  default_budget: number | null;
  default_currency: string | null;
  default_billing_type: "fixed" | "hourly" | "retainer" | null;
  default_hourly_rate: number | null;
  default_tasks: { title: string }[] | null;
};

const CURRENCIES = ["EUR", "USD", "GBP", "SEK"];

export default function NewProjectScreen() {
  const { clientId: preselectedClientId } = useLocalSearchParams<{
    clientId?: string;
  }>();

  const [title, setTitle] = useState("");
  const [clients, setClients] = useState<Client[]>([]);
  const [clientId, setClientId] = useState<string | null>(
    preselectedClientId ?? null,
  );
  const [description, setDescription] = useState("");
  const [budget, setBudget] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [billingType, setBillingType] = useState<"fixed" | "hourly" | "retainer">(
    "fixed",
  );
  const [hourlyRate, setHourlyRate] = useState("");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [loadingClients, setLoadingClients] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);

  useEffect(() => {
    Promise.all([
      supabase
        .from("clients")
        .select("id, name, company")
        .order("name", { ascending: true }),
      supabase
        .from("project_templates")
        .select(
          "id, name, description, default_budget, default_currency, default_billing_type, default_hourly_rate, default_tasks",
        )
        .order("name", { ascending: true }),
    ]).then(([c, t]) => {
      if (c.error) console.error("[NewProject] clients load failed", c.error);
      setClients((c.data as Client[]) ?? []);
      setTemplates((t.data as Template[]) ?? []);
      setLoadingClients(false);
    });
  }, []);

  function applyTemplate(tpl: Template | null) {
    setTemplateId(tpl?.id ?? null);
    if (!tpl) return;
    setDescription(tpl.description ?? "");
    setBudget(tpl.default_budget ? String(tpl.default_budget) : "");
    setCurrency(tpl.default_currency ?? "EUR");
    setBillingType(tpl.default_billing_type ?? "fixed");
    setHourlyRate(
      tpl.default_hourly_rate ? String(tpl.default_hourly_rate) : "",
    );
    if (!title.trim()) setTitle(tpl.name);
  }

  const selectedClient = clients.find((c) => c.id === clientId) ?? null;

  async function handleSave() {
    if (!title.trim()) {
      Alert.alert("Title required", "Please enter a project title.");
      return;
    }
    if (!clientId) {
      Alert.alert("Client required", "Please select a client.");
      return;
    }
    if (budget && Number.isNaN(parseFloat(budget))) {
      Alert.alert("Budget invalid", "Budget must be a number.");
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
      .from("projects")
      .insert({
        user_id: user.id,
        client_id: clientId,
        title: title.trim(),
        description: description.trim() || null,
        budget: budget ? parseFloat(budget) : null,
        currency,
        start_date: startDate || null,
        end_date: endDate || null,
        status: "active",
        billing_type: billingType,
        hourly_rate:
          billingType === "hourly" && hourlyRate
            ? parseFloat(hourlyRate)
            : null,
      })
      .select("id")
      .single();
    setSaving(false);
    if (error) {
      Alert.alert("Could not save", error.message);
      return;
    }

    // If a template was applied, seed its default tasks on the new project.
    if (data?.id && templateId) {
      const tpl = templates.find((t) => t.id === templateId);
      const defaults = Array.isArray(tpl?.default_tasks)
        ? tpl!.default_tasks
        : [];
      if (defaults.length > 0) {
        const rows = defaults
          .filter((t) => t && t.title?.trim())
          .map((t, i) => ({
            user_id: user.id,
            project_id: data.id,
            title: t.title.trim(),
            sort_order: i,
          }));
        if (rows.length > 0) {
          supabase
            .from("tasks")
            .insert(rows)
            .then(({ error: taskErr }) => {
              if (taskErr) {
                console.warn(
                  "[new-project] task seed failed",
                  taskErr.message,
                );
              }
            });
        }
      }
    }

    if (data?.id) {
      router.replace(`/(app)/projects/${data.id}`);
    } else if (router.canGoBack()) {
      router.back();
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        {templates.length > 0 && (
          <Field label="From template (optional)">
            <TouchableOpacity
              onPress={() => setTemplatePickerOpen(true)}
              className="bg-white rounded-xl px-4 py-3 border border-gray-100 flex-row items-center justify-between"
            >
              <Text
                className={`text-base ${templateId ? "text-gray-900" : "text-gray-400"}`}
              >
                {templates.find((t) => t.id === templateId)?.name ??
                  "Pick a template"}
              </Text>
              <ChevronDown size={18} color="#9B9B97" />
            </TouchableOpacity>
          </Field>
        )}

        <Field label="Title" required>
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Website redesign"
            value={title}
            onChangeText={setTitle}
            autoFocus
          />
        </Field>

        <Field label="Client" required>
          {loadingClients ? (
            <View className="bg-white rounded-xl px-4 py-3 border border-gray-100">
              <ActivityIndicator color="#1D9E75" />
            </View>
          ) : clients.length === 0 ? (
            <TouchableOpacity
              onPress={() => {
                if (router.canGoBack()) router.back();
                router.push("/(app)/clients/new");
              }}
              className="bg-white rounded-xl px-4 py-3 border border-gray-100"
            >
              <Text className="text-base text-primary">
                Add a client first →
              </Text>
            </TouchableOpacity>
          ) : (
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
          )}
        </Field>

        <Field label="Description">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="What is this project about?"
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={4}
            style={{ minHeight: 96, textAlignVertical: "top" }}
          />
        </Field>

        <Field label="Billing">
          <View className="flex-row gap-2">
            {(["fixed", "hourly", "retainer"] as const).map((t) => (
              <TouchableOpacity
                key={t}
                onPress={() => setBillingType(t)}
                className={`flex-1 rounded-xl py-2 border ${
                  billingType === t
                    ? "bg-primary border-primary"
                    : "bg-white border-gray-100"
                }`}
              >
                <Text
                  className={`text-sm font-medium text-center capitalize ${
                    billingType === t ? "text-white" : "text-gray-700"
                  }`}
                >
                  {t}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text className="text-xs text-gray-500 mt-2">
            {billingType === "hourly"
              ? "Time entries on this project use the hourly rate below."
              : billingType === "retainer"
                ? "Predictable cadence — use Recurring invoices to bill it."
                : "Single agreed total. Use the budget field below."}
          </Text>
        </Field>

        <View className="flex-row gap-3">
          {billingType === "hourly" ? (
            <View className="flex-[2]">
              <Field label="Hourly rate">
                <TextInput
                  className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
                  placeholder="0.00"
                  value={hourlyRate}
                  onChangeText={(t) =>
                    setHourlyRate(t.replace(/[^0-9.]/g, ""))
                  }
                  keyboardType="decimal-pad"
                />
              </Field>
            </View>
          ) : (
            <View className="flex-[2]">
              <Field label="Budget">
                <TextInput
                  className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
                  placeholder="0.00"
                  value={budget}
                  onChangeText={(t) => setBudget(t.replace(/[^0-9.]/g, ""))}
                  keyboardType="decimal-pad"
                />
              </Field>
            </View>
          )}
          <View className="flex-1">
            <Field label="Currency">
              <CurrencyPicker value={currency} onChange={setCurrency} />
            </Field>
          </View>
        </View>

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field label="Start date">
              <DateField value={startDate} onChange={setStartDate} />
            </Field>
          </View>
          <View className="flex-1">
            <Field label="End date">
              <DateField
                value={endDate}
                onChange={setEndDate}
                minimumDate={startDate ? new Date(startDate) : undefined}
              />
            </Field>
          </View>
        </View>

        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          className={`rounded-xl py-4 items-center mt-4 ${
            saving ? "bg-primary/60" : "bg-primary"
          }`}
        >
          <Text className="text-white font-semibold text-base">
            {saving ? "Saving..." : "Save project"}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <ClientPickerModal
        visible={clientPickerOpen}
        clients={clients}
        selectedId={clientId}
        onClose={() => setClientPickerOpen(false)}
        onSelect={(id) => {
          setClientId(id);
          setClientPickerOpen(false);
        }}
      />

      <Modal
        visible={templatePickerOpen}
        animationType="slide"
        onRequestClose={() => setTemplatePickerOpen(false)}
      >
        <View className="flex-1 bg-surface">
          <View className="px-4 py-3 flex-row items-center border-b border-gray-100 bg-white">
            <Text className="text-lg font-semibold text-gray-900 flex-1">
              Pick a template
            </Text>
            <TouchableOpacity
              onPress={() => setTemplatePickerOpen(false)}
              className="p-1"
            >
              <Text className="text-base text-gray-600">Cancel</Text>
            </TouchableOpacity>
          </View>
          <FlatList
            data={templates}
            keyExtractor={(t) => t.id}
            ListHeaderComponent={
              <TouchableOpacity
                onPress={() => {
                  applyTemplate(null);
                  setTemplatePickerOpen(false);
                }}
                className="px-4 py-3 bg-white border-b border-gray-100"
              >
                <Text className="text-base text-gray-500">(No template)</Text>
              </TouchableOpacity>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => {
                  applyTemplate(item);
                  setTemplatePickerOpen(false);
                }}
                className="px-4 py-3 flex-row items-center bg-white border-b border-gray-100"
              >
                <View className="flex-1">
                  <Text className="text-base text-gray-900">{item.name}</Text>
                  <Text className="text-xs text-gray-500 mt-0.5">
                    {item.default_billing_type ?? "fixed"} ·{" "}
                    {item.default_currency ?? "EUR"}
                    {item.default_tasks && item.default_tasks.length > 0
                      ? ` · ${item.default_tasks.length} tasks`
                      : ""}
                  </Text>
                </View>
                {templateId === item.id && <Check size={18} color="#1D9E75" />}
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
    <View className="mb-4">
      <Text className="text-sm font-medium text-gray-700 mb-2">
        {label}
        {required && <Text className="text-red-500"> *</Text>}
      </Text>
      {children}
    </View>
  );
}

function CurrencyPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        className="bg-white rounded-xl px-4 py-3 border border-gray-100 flex-row items-center justify-between"
      >
        <Text className="text-base text-gray-900">{value}</Text>
        <ChevronDown size={18} color="#9B9B97" />
      </TouchableOpacity>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <TouchableOpacity
          className="flex-1 bg-black/40 items-center justify-center"
          activeOpacity={1}
          onPress={() => setOpen(false)}
        >
          <View className="bg-white rounded-2xl w-64 overflow-hidden">
            {CURRENCIES.map((c, i) => (
              <View key={c}>
                <TouchableOpacity
                  onPress={() => {
                    onChange(c);
                    setOpen(false);
                  }}
                  className="px-4 py-3 flex-row items-center justify-between"
                >
                  <Text className="text-base text-gray-900">{c}</Text>
                  {value === c && <Check size={18} color="#1D9E75" />}
                </TouchableOpacity>
                {i < CURRENCIES.length - 1 && (
                  <View className="h-px bg-gray-100" />
                )}
              </View>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

function ClientPickerModal({
  visible,
  clients,
  selectedId,
  onClose,
  onSelect,
}: {
  visible: boolean;
  clients: Client[];
  selectedId: string | null;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableOpacity
        className="flex-1 bg-black/40 items-center justify-center px-4"
        activeOpacity={1}
        onPress={onClose}
      >
        <View
          className="bg-white rounded-2xl w-full max-w-md overflow-hidden"
          style={{ maxHeight: "70%" }}
        >
          <Text className="px-4 pt-4 pb-2 text-base font-semibold text-gray-900">
            Choose a client
          </Text>
          <FlatList
            data={clients}
            keyExtractor={(c) => c.id}
            ItemSeparatorComponent={() => (
              <View className="h-px bg-gray-100 ml-4" />
            )}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => onSelect(item.id)}
                className="px-4 py-3 flex-row items-center justify-between"
              >
                <View className="flex-1">
                  <Text className="text-base text-gray-900">{item.name}</Text>
                  {item.company && (
                    <Text className="text-xs text-gray-500 mt-0.5">
                      {item.company}
                    </Text>
                  )}
                </View>
                {selectedId === item.id && (
                  <Check size={18} color="#1D9E75" />
                )}
              </TouchableOpacity>
            )}
          />
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

