import { useEffect, useMemo, useState } from "react";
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
import { Stack, router, useLocalSearchParams } from "expo-router";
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

const CURRENCIES = ["EUR", "USD", "GBP", "SEK"];

export default function NewEstimateScreen() {
  const {
    clientId: preselectedClientId,
    id: editingId,
  } = useLocalSearchParams<{ clientId?: string; id?: string }>();

  const isEditing = !!editingId;

  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);

  const [clientId, setClientId] = useState<string | null>(
    preselectedClientId ?? null,
  );
  const [projectId, setProjectId] = useState<string | null>(null);
  const [estimateNumber, setEstimateNumber] = useState("");
  const [lineItems, setLineItems] = useState<LineItem[]>([
    {
      key: String(Math.random()),
      description: "",
      quantity: "1",
      unit_price: "",
    },
  ]);
  const [taxRate, setTaxRate] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [validUntil, setValidUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [discountType, setDiscountType] = useState<"flat" | "percent">("flat");
  const [discountLabel, setDiscountLabel] = useState("");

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
      supabase.from("estimates").select("estimate_number"),
      isEditing
        ? supabase
            .from("estimates")
            .select(
              "id, client_id, project_id, estimate_number, line_items, tax_rate, currency, valid_until, notes, status, discount_amount, discount_type, discount_label",
            )
            .eq("id", editingId!)
            .single()
        : Promise.resolve({ data: null, error: null }),
    ]).then(([clientsRes, projectsRes, estsRes, existingRes]) => {
      setClients((clientsRes.data as Client[]) ?? []);
      setProjects((projectsRes.data as Project[]) ?? []);

      if (isEditing && existingRes.data) {
        const est = existingRes.data as any;
        if (est.status !== "draft") {
          Alert.alert(
            "Cannot edit",
            "Only draft estimates can be edited. Once sent, an estimate is locked.",
          );
          router.replace(`/(app)/estimates/${est.id}` as any);
          return;
        }
        setClientId(est.client_id);
        setProjectId(est.project_id ?? null);
        setEstimateNumber(est.estimate_number ?? "");
        setTaxRate(est.tax_rate ? String(est.tax_rate) : "");
        setCurrency(est.currency ?? "EUR");
        setValidUntil(est.valid_until ?? "");
        setNotes(est.notes ?? "");
        setDiscountAmount(
          est.discount_amount && Number(est.discount_amount) > 0
            ? String(est.discount_amount)
            : "",
        );
        setDiscountType((est.discount_type as "flat" | "percent") ?? "flat");
        setDiscountLabel(est.discount_label ?? "");
        const items = Array.isArray(est.line_items) ? est.line_items : [];
        if (items.length) {
          setLineItems(
            items.map((li: any) => ({
              key: String(Math.random()),
              description: String(li.description ?? ""),
              quantity: String(li.quantity ?? "1"),
              unit_price: String(li.unit_price ?? ""),
            })),
          );
        }
      } else {
        setEstimateNumber(suggestNextEstimateNumber(estsRes.data ?? []));
      }
      setLoadingClients(false);
    });
  }, [editingId, isEditing]);

  const selectedClient = clients.find((c) => c.id === clientId) ?? null;
  const selectedProject = projects.find((p) => p.id === projectId) ?? null;
  const projectsForClient = projects.filter((p) => p.client_id === clientId);

  const { subtotal, discountValue, netSubtotal, taxAmount, total } =
    useMemo(() => {
      const sub = lineItems.reduce((s, li) => {
        const q = parseFloat(li.quantity) || 0;
        const up = parseFloat(li.unit_price) || 0;
        return s + q * up;
      }, 0);
      const rawDisc = parseFloat(discountAmount) || 0;
      const disc =
        discountType === "percent"
          ? sub * (rawDisc / 100)
          : Math.min(rawDisc, sub);
      const net = Math.max(0, sub - disc);
      const rate = parseFloat(taxRate) || 0;
      const tax = net * (rate / 100);
      return {
        subtotal: round2(sub),
        discountValue: round2(disc),
        netSubtotal: round2(net),
        taxAmount: round2(tax),
        total: round2(net + tax),
      };
    }, [lineItems, taxRate, discountAmount, discountType]);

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

    setSaving(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSaving(false);
      Alert.alert("Not signed in", "Please sign in again.");
      return;
    }

    const payload = {
      client_id: clientId,
      project_id: projectId,
      estimate_number: estimateNumber.trim() || null,
      line_items: cleaned,
      subtotal,
      tax_rate: parseFloat(taxRate) || 0,
      tax_amount: taxAmount,
      total,
      currency,
      valid_until: validUntil || null,
      notes: notes.trim() || null,
      discount_amount: parseFloat(discountAmount) || 0,
      discount_type: discountType,
      discount_label: discountLabel.trim() || null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = isEditing
      ? await supabase
          .from("estimates")
          .update(payload)
          .eq("id", editingId!)
          .eq("status", "draft")
          .select("id")
          .single()
      : await supabase
          .from("estimates")
          .insert({ ...payload, user_id: user.id, status: "draft" })
          .select("id")
          .single();

    setSaving(false);
    if (error) {
      Alert.alert("Could not save", error.message);
      return;
    }
    if (data?.id) router.replace(`/(app)/estimates/${data.id}` as any);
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
      <Stack.Screen
        options={{ title: isEditing ? "Edit estimate" : "New estimate" }}
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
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

        <Field label="Estimate number">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="EST-001"
            value={estimateNumber}
            onChangeText={setEstimateNumber}
            autoCorrect={false}
            autoCapitalize="characters"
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
                  className={`text-sm font-medium ${currency === c ? "text-white" : "text-gray-700"}`}
                >
                  {c}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </Field>

        <Field label="Valid until">
          <DateField value={validUntil} onChange={setValidUntil} />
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

        <View className="bg-white rounded-xl px-4 py-3 mb-4">
          <SummaryRow
            label="Subtotal"
            value={`${symbol}${subtotal.toFixed(2)}`}
          />

          <View className="flex-row items-center justify-between mt-3">
            <Text className="text-sm text-gray-600">Discount</Text>
            <View className="flex-row items-center gap-2">
              <TextInput
                className="bg-surface rounded-lg px-3 py-1.5 text-base text-gray-900 border border-gray-100 w-20 text-right"
                placeholder="0"
                keyboardType="decimal-pad"
                value={discountAmount}
                onChangeText={(v) =>
                  setDiscountAmount(v.replace(/[^0-9.]/g, ""))
                }
              />
              <TouchableOpacity
                onPress={() =>
                  setDiscountType(discountType === "flat" ? "percent" : "flat")
                }
                className="bg-surface rounded-lg px-3 py-1.5 border border-gray-100"
              >
                <Text className="text-sm text-gray-900 font-medium">
                  {discountType === "flat" ? symbol : "%"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          {discountValue > 0 && (
            <>
              <TextInput
                className="bg-surface rounded-lg px-3 py-1.5 text-sm text-gray-700 border border-gray-100 mt-2"
                placeholder="Discount label (optional)"
                value={discountLabel}
                onChangeText={setDiscountLabel}
                maxLength={48}
              />
              <SummaryRow
                label={`Discount${
                  discountType === "percent"
                    ? ` (${parseFloat(discountAmount) || 0}%)`
                    : ""
                }`}
                value={`−${symbol}${discountValue.toFixed(2)}`}
              />
              <SummaryRow
                label="After discount"
                value={`${symbol}${netSubtotal.toFixed(2)}`}
              />
            </>
          )}

          <View className="flex-row items-center justify-between mt-2">
            <Text className="text-sm text-gray-600">Tax rate (%)</Text>
            <TextInput
              className="bg-surface rounded-lg px-3 py-1.5 text-base text-gray-900 border border-gray-100 w-20 text-right"
              placeholder="0"
              keyboardType="decimal-pad"
              value={taxRate}
              onChangeText={(t) => setTaxRate(t.replace(/[^0-9.]/g, ""))}
            />
          </View>
          <SummaryRow label="Tax" value={`${symbol}${taxAmount.toFixed(2)}`} />
          <View className="h-px bg-gray-100 my-2" />
          <SummaryRow
            label="Total"
            value={`${symbol}${total.toFixed(2)}`}
            bold
          />
        </View>

        <Field label="Notes">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Visible to your client"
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
            {saving
              ? "Saving…"
              : isEditing
                ? "Save changes"
                : "Save as draft"}
          </Text>
        </TouchableOpacity>
        <Text className="text-xs text-gray-400 text-center mt-2 mb-2">
          You'll be able to send it from the estimate detail page.
        </Text>
      </ScrollView>

      {/* Client picker modal */}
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

      {/* Project picker modal */}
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

function SummaryRow({
  label,
  value,
  bold,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <View className="flex-row items-center justify-between py-1">
      <Text
        className={`${bold ? "text-base font-semibold text-gray-900" : "text-sm text-gray-600"}`}
      >
        {label}
      </Text>
      <Text
        className={`${bold ? "text-base font-semibold text-gray-900" : "text-sm text-gray-900"}`}
      >
        {value}
      </Text>
    </View>
  );
}

function suggestNextEstimateNumber(
  existing: { estimate_number: string | null }[],
): string {
  const year = new Date().getFullYear();
  const prefix = `EST-${year}-`;
  let max = 0;
  for (const e of existing) {
    if (!e.estimate_number?.startsWith(prefix)) continue;
    const n = parseInt(e.estimate_number.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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
