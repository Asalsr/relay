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
import { ChevronDown, Check, Plus, X, Info, Clock } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { supabase } from "../../../lib/supabase";
import DateField from "../../../components/DateField";
import { formatHours } from "../../../lib/time";

type Client = { id: string; name: string; company: string | null };
type Project = { id: string; title: string; client_id: string };
type LineItem = {
  key: string;
  description: string;
  quantity: string;
  unit_price: string;
};
type UnbilledEntry = {
  id: string;
  project_id: string;
  description: string | null;
  duration_seconds: number;
  hourly_rate: number | null;
  started_at: string;
  project_title: string;
};

const CURRENCIES = ["EUR", "USD", "GBP", "SEK"];

export default function NewInvoiceScreen() {
  const {
    clientId: preselectedClientId,
    projectId: preselectedProjectId,
    id: editingId,
  } = useLocalSearchParams<{
    clientId?: string;
    projectId?: string;
    id?: string;
  }>();

  const { t, i18n } = useTranslation();
  const isEditing = !!editingId;
  const [showEFatturaNote, setShowEFatturaNote] = useState(false);

  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);

  const [clientId, setClientId] = useState<string | null>(
    preselectedClientId ?? null,
  );
  const [projectId, setProjectId] = useState<string | null>(
    preselectedProjectId ?? null,
  );
  const [invoiceNumber, setInvoiceNumber] = useState("");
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
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [discountType, setDiscountType] = useState<"flat" | "percent">("flat");
  const [discountLabel, setDiscountLabel] = useState("");
  const [lateFeeAmount, setLateFeeAmount] = useState("");
  const [lateFeeType, setLateFeeType] = useState<"flat" | "percent">("flat");
  const [depositAmount, setDepositAmount] = useState("");
  const [depositType, setDepositType] = useState<"flat" | "percent">("percent");

  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [unbilled, setUnbilled] = useState<UnbilledEntry[]>([]);
  const [timeSheetOpen, setTimeSheetOpen] = useState(false);
  // Entries we've added to this invoice's line items — we stamp invoiced_in
  // on these after the invoice is saved successfully.
  const [stagedEntryIds, setStagedEntryIds] = useState<string[]>([]);

  useEffect(() => {
    Promise.all([
      supabase.from("clients").select("id, name, company").order("name"),
      supabase.from("projects").select("id, title, client_id").order("created_at", { ascending: false }),
      supabase.from("invoices").select("invoice_number"),
      isEditing
        ? supabase
            .from("invoices")
            .select(
              "id, client_id, project_id, invoice_number, line_items, tax_rate, currency, due_date, notes, status, discount_amount, discount_type, discount_label, late_fee_amount, late_fee_type, deposit_amount, deposit_type",
            )
            .eq("id", editingId!)
            .single()
        : Promise.resolve({ data: null, error: null }),
    ]).then(([clientsRes, projectsRes, invoicesRes, existingRes]) => {
      setClients((clientsRes.data as Client[]) ?? []);
      setProjects((projectsRes.data as Project[]) ?? []);

      if (isEditing && existingRes.data) {
        const inv = existingRes.data as any;
        if (inv.status !== "draft") {
          Alert.alert(
            "Cannot edit",
            "Only draft invoices can be edited. Once sent, an invoice is locked.",
          );
          router.replace(`/(app)/invoices/${inv.id}`);
          return;
        }
        setClientId(inv.client_id);
        setProjectId(inv.project_id ?? null);
        setInvoiceNumber(inv.invoice_number ?? "");
        setTaxRate(inv.tax_rate ? String(inv.tax_rate) : "");
        setCurrency(inv.currency ?? "EUR");
        setDueDate(inv.due_date ?? "");
        setNotes(inv.notes ?? "");
        setDiscountAmount(
          inv.discount_amount && Number(inv.discount_amount) > 0
            ? String(inv.discount_amount)
            : "",
        );
        setDiscountType((inv.discount_type as "flat" | "percent") ?? "flat");
        setDiscountLabel(inv.discount_label ?? "");
        setLateFeeAmount(
          inv.late_fee_amount && Number(inv.late_fee_amount) > 0
            ? String(inv.late_fee_amount)
            : "",
        );
        setLateFeeType((inv.late_fee_type as "flat" | "percent") ?? "flat");
        setDepositAmount(
          inv.deposit_amount && Number(inv.deposit_amount) > 0
            ? String(inv.deposit_amount)
            : "",
        );
        setDepositType((inv.deposit_type as "flat" | "percent") ?? "percent");
        const items = Array.isArray(inv.line_items) ? inv.line_items : [];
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
        setInvoiceNumber(suggestNextInvoiceNumber(invoicesRes.data ?? []));
      }
      setLoadingClients(false);
    });

    // Italian e-fattura caveat. We can't generate FatturaPA XML or submit
    // to the SdI, so Italian Partita IVA users still need a compliance tool
    // (their accountant, Fatture in Cloud, Aruba SdI Hub, etc.). Surface a
    // one-time-per-screen note rather than make people guess.
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      supabase
        .from("users")
        .select("business_country, business_tax_id, language")
        .eq("id", user.id)
        .single()
        .then(({ data }) => {
          if (!data) return;
          const looksItalian =
            (data.business_country ?? "").toUpperCase() === "IT" ||
            /^\s*it/i.test(data.business_tax_id ?? "") ||
            /\b(iva|p\.\s*iva)\b/i.test(data.business_tax_id ?? "") ||
            (data.language === "it" && (data.business_country ?? "") === "");
          setShowEFatturaNote(looksItalian);
        });
    });
  }, [editingId, isEditing]);

  const selectedClient = clients.find((c) => c.id === clientId) ?? null;
  const selectedProject = projects.find((p) => p.id === projectId) ?? null;
  const projectsForClient = projects.filter((p) => p.client_id === clientId);

  // Whenever the chosen client (or project) changes, reload the un-invoiced
  // billable time entries for that scope so we can surface them in the UI.
  useEffect(() => {
    if (!clientId) {
      setUnbilled([]);
      return;
    }
    const projectIds = projectsForClient.map((p) => p.id);
    const scopedIds = projectId ? [projectId] : projectIds;
    if (scopedIds.length === 0) {
      setUnbilled([]);
      return;
    }
    supabase
      .from("time_entries")
      .select(
        "id, project_id, description, duration_seconds, hourly_rate, started_at, projects(title)",
      )
      .in("project_id", scopedIds)
      .eq("billable", true)
      .is("invoiced_in", null)
      .not("ended_at", "is", null)
      .order("started_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) {
          console.warn("[new-invoice] unbilled load failed", error);
          setUnbilled([]);
          return;
        }
        setUnbilled(
          (data ?? []).map((e: any) => ({
            id: e.id,
            project_id: e.project_id,
            description: e.description,
            duration_seconds: e.duration_seconds ?? 0,
            hourly_rate: e.hourly_rate,
            started_at: e.started_at,
            project_title: e.projects?.title ?? "Project",
          })),
        );
      });
    // intentionally NOT including projectsForClient in deps — it's
    // recomputed every render, would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, projectId, projects.length]);

  // Filter out entries the user has already added in this session
  const availableUnbilled = unbilled.filter(
    (e) => !stagedEntryIds.includes(e.id),
  );
  const unbilledTotalSeconds = availableUnbilled.reduce(
    (s, e) => s + (e.duration_seconds || 0),
    0,
  );
  const unbilledTotalAmount = availableUnbilled.reduce(
    (s, e) => s + (e.duration_seconds / 3600) * Number(e.hourly_rate ?? 0),
    0,
  );

  function addTimeEntriesToInvoice(entries: UnbilledEntry[]) {
    if (entries.length === 0) return;
    const newLines: LineItem[] = entries.map((e) => {
      const hours = +(e.duration_seconds / 3600).toFixed(2);
      const desc = e.description
        ? `${e.project_title} — ${e.description}`
        : `${e.project_title} — time`;
      return {
        key: `time-${e.id}`,
        description: desc,
        quantity: String(hours),
        unit_price: String(e.hourly_rate ?? 0),
      };
    });
    // If the only existing line is the empty starter, replace it; otherwise append.
    setLineItems((prev) => {
      const starterEmpty =
        prev.length === 1 &&
        !prev[0].description.trim() &&
        !parseFloat(prev[0].unit_price);
      return starterEmpty ? newLines : [...prev, ...newLines];
    });
    setStagedEntryIds((prev) => [...prev, ...entries.map((e) => e.id)]);
    setTimeSheetOpen(false);
  }

  const { subtotal, discountValue, netSubtotal, taxAmount, total } = useMemo(() => {
    const sub = lineItems.reduce((s, li) => {
      const q = parseFloat(li.quantity) || 0;
      const up = parseFloat(li.unit_price) || 0;
      return s + q * up;
    }, 0);
    const rawDisc = parseFloat(discountAmount) || 0;
    const disc =
      discountType === "percent" ? sub * (rawDisc / 100) : Math.min(rawDisc, sub);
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
    const cleanedItems = lineItems
      .map((li) => ({
        description: li.description.trim(),
        quantity: parseFloat(li.quantity) || 0,
        unit_price: parseFloat(li.unit_price) || 0,
      }))
      .filter((li) => li.description && li.quantity > 0);
    if (cleanedItems.length === 0) {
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
      invoice_number: invoiceNumber.trim() || null,
      line_items: cleanedItems,
      subtotal,
      tax_rate: parseFloat(taxRate) || 0,
      tax_amount: taxAmount,
      total,
      currency,
      due_date: dueDate || null,
      notes: notes.trim() || null,
      discount_amount: parseFloat(discountAmount) || 0,
      discount_type: discountType,
      discount_label: discountLabel.trim() || null,
      late_fee_amount: parseFloat(lateFeeAmount) || 0,
      late_fee_type: lateFeeType,
      deposit_amount: parseFloat(depositAmount) || 0,
      deposit_type: depositType,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = isEditing
      ? await supabase
          .from("invoices")
          .update(payload)
          .eq("id", editingId!)
          .eq("status", "draft")
          .select("id")
          .single()
      : await supabase
          .from("invoices")
          .insert({
            ...payload,
            user_id: user.id,
            status: "draft",
          })
          .select("id")
          .single();

    setSaving(false);
    if (error) {
      Alert.alert("Could not save", error.message);
      return;
    }

    // Stamp invoiced_in on any time entries we just rolled into this invoice.
    // Fire-and-forget — if it fails, the entries will still appear as
    // unbilled next time, which is the safer error mode than double-billing.
    if (data?.id && stagedEntryIds.length > 0) {
      supabase
        .from("time_entries")
        .update({
          invoiced_in: data.id,
          updated_at: new Date().toISOString(),
        })
        .in("id", stagedEntryIds)
        .then(({ error: stampErr }) => {
          if (stampErr) {
            console.warn(
              "[new-invoice] could not stamp time entries",
              stampErr.message,
            );
          }
        });
    }

    if (data?.id) router.replace(`/(app)/invoices/${data.id}`);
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
          You need a client before you can create an invoice.
        </Text>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            router.push("/(app)/clients/new");
          }}
          className="bg-primary rounded-xl px-5 py-3"
        >
          <Text className="text-white font-semibold">Add a client</Text>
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
        options={{ title: isEditing ? "Edit invoice" : "New invoice" }}
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        {showEFatturaNote && (
          <View className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 mb-4 flex-row">
            <Info size={18} color="#B45309" />
            <View className="ml-2 flex-1">
              <Text className="text-sm font-semibold text-amber-900 mb-1">
                {t("efattura.title")}
              </Text>
              <Text className="text-xs text-amber-900 leading-5">
                {t("efattura.body")}
              </Text>
            </View>
          </View>
        )}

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

        <Field label="Invoice number">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="INV-001"
            value={invoiceNumber}
            onChangeText={setInvoiceNumber}
            autoCapitalize="characters"
            autoCorrect={false}
          />
        </Field>

        {availableUnbilled.length > 0 && (
          <TouchableOpacity
            onPress={() => setTimeSheetOpen(true)}
            className="bg-primary/10 border border-primary/30 rounded-2xl px-4 py-3 mb-3 flex-row items-center"
          >
            <Clock size={18} color="#1D9E75" />
            <View className="ml-2 flex-1">
              <Text className="text-sm font-semibold text-gray-900">
                {availableUnbilled.length} unbilled time{" "}
                {availableUnbilled.length === 1 ? "entry" : "entries"} ·{" "}
                {formatHours(unbilledTotalSeconds)}
                {unbilledTotalAmount > 0
                  ? ` · ${currencySymbol(currency)}${unbilledTotalAmount.toFixed(2)}`
                  : ""}
              </Text>
              <Text className="text-xs text-gray-600 mt-0.5">
                Tap to add them as line items
              </Text>
            </View>
            <Text className="text-sm font-medium text-primary">Add →</Text>
          </TouchableOpacity>
        )}

        <View className="mt-2 mb-2 flex-row items-center justify-between">
          <Text className="text-sm font-medium text-gray-700">
            Line items <Text className="text-red-500">*</Text>
          </Text>
          <TouchableOpacity onPress={addLine} className="flex-row items-center">
            <Plus size={14} color="#1D9E75" />
            <Text className="text-sm font-medium text-primary ml-1">
              Add line
            </Text>
          </TouchableOpacity>
        </View>

        {lineItems.map((li) => (
          <LineItemRow
            key={li.key}
            line={li}
            symbol={symbol}
            onChange={(field, value) => updateLine(li.key, field, value)}
            onRemove={() => removeLine(li.key)}
            canRemove={lineItems.length > 1}
          />
        ))}

        <View className="bg-white rounded-2xl p-4 mt-2 mb-4">
          <SummaryRow label="Subtotal" value={`${symbol}${subtotal.toFixed(2)}`} />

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
                placeholder="Discount label (optional) — e.g. Repeat client"
                value={discountLabel}
                onChangeText={setDiscountLabel}
                maxLength={48}
              />
              <SummaryRow
                label={`Discount${
                  discountType === "percent" ? ` (${parseFloat(discountAmount) || 0}%)` : ""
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

          <View className="h-px bg-gray-100 my-3" />
          <Text className="text-xs text-gray-500 mb-2">
            Optional: require a deposit before the work starts. We'll generate
            a deposit-only payment link first, then a balance link after the
            deposit clears.
          </Text>
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-gray-600">Deposit</Text>
            <View className="flex-row items-center gap-2">
              <TextInput
                className="bg-surface rounded-lg px-3 py-1.5 text-base text-gray-900 border border-gray-100 w-20 text-right"
                placeholder="0"
                keyboardType="decimal-pad"
                value={depositAmount}
                onChangeText={(v) =>
                  setDepositAmount(v.replace(/[^0-9.]/g, ""))
                }
              />
              <TouchableOpacity
                onPress={() =>
                  setDepositType(depositType === "flat" ? "percent" : "flat")
                }
                className="bg-surface rounded-lg px-3 py-1.5 border border-gray-100"
              >
                <Text className="text-sm text-gray-900 font-medium">
                  {depositType === "flat" ? symbol : "%"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View className="h-px bg-gray-100 my-3" />
          <Text className="text-xs text-gray-500 mb-2">
            Optional: late fee applied automatically when the invoice goes
            overdue. You can also apply it manually from the invoice detail.
          </Text>
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-gray-600">Late fee</Text>
            <View className="flex-row items-center gap-2">
              <TextInput
                className="bg-surface rounded-lg px-3 py-1.5 text-base text-gray-900 border border-gray-100 w-20 text-right"
                placeholder="0"
                keyboardType="decimal-pad"
                value={lateFeeAmount}
                onChangeText={(v) =>
                  setLateFeeAmount(v.replace(/[^0-9.]/g, ""))
                }
              />
              <TouchableOpacity
                onPress={() =>
                  setLateFeeType(lateFeeType === "flat" ? "percent" : "flat")
                }
                className="bg-surface rounded-lg px-3 py-1.5 border border-gray-100"
              >
                <Text className="text-sm text-gray-900 font-medium">
                  {lateFeeType === "flat" ? symbol : "%"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field label="Currency">
              <CurrencyPicker value={currency} onChange={setCurrency} />
            </Field>
          </View>
          <View className="flex-1">
            <Field label="Due date">
              <DateField value={dueDate} onChange={setDueDate} />
            </Field>
          </View>
        </View>

        <Field label="Notes">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Visible to the client"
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
          className={`rounded-xl py-4 items-center mt-2 ${saving ? "bg-primary/60" : "bg-primary"}`}
        >
          <Text className="text-white font-semibold text-base">
            {saving
              ? "Saving..."
              : isEditing
                ? "Update draft"
                : "Save as draft"}
          </Text>
        </TouchableOpacity>
        <Text className="text-xs text-gray-400 text-center mt-3">
          You'll be able to send it from the invoice detail page.
        </Text>
      </ScrollView>

      <PickerModal
        visible={clientPickerOpen}
        title="Choose a client"
        items={clients.map((c) => ({
          id: c.id,
          label: c.name,
          sub: c.company,
        }))}
        selectedId={clientId}
        onClose={() => setClientPickerOpen(false)}
        onSelect={(id) => {
          setClientId(id);
          if (id !== clientId) setProjectId(null);
          setClientPickerOpen(false);
        }}
      />
      <PickerModal
        visible={projectPickerOpen}
        title="Choose a project"
        items={projectsForClient.map((p) => ({ id: p.id, label: p.title }))}
        selectedId={projectId}
        clearable
        onClose={() => setProjectPickerOpen(false)}
        onSelect={(id) => {
          setProjectId(id);
          setProjectPickerOpen(false);
        }}
      />
      <UnbilledTimeModal
        visible={timeSheetOpen}
        entries={availableUnbilled}
        currency={currency}
        onClose={() => setTimeSheetOpen(false)}
        onAdd={addTimeEntriesToInvoice}
      />
    </KeyboardAvoidingView>
  );
}

function UnbilledTimeModal({
  visible,
  entries,
  currency,
  onClose,
  onAdd,
}: {
  visible: boolean;
  entries: UnbilledEntry[];
  currency: string;
  onClose: () => void;
  onAdd: (entries: UnbilledEntry[]) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (visible) {
      // Pre-select everything by default — most freelancers will want all of it
      setSelected(new Set(entries.map((e) => e.id)));
    }
  }, [visible, entries]);

  const symbol = currencySymbol(currency);
  const chosen = entries.filter((e) => selected.has(e.id));
  const totalSeconds = chosen.reduce(
    (s, e) => s + (e.duration_seconds || 0),
    0,
  );
  const totalAmount = chosen.reduce(
    (s, e) => s + (e.duration_seconds / 3600) * Number(e.hourly_rate ?? 0),
    0,
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-black/40 justify-end">
        <View className="bg-white rounded-t-3xl px-4 pt-4 pb-6" style={{ maxHeight: "85%" }}>
          <View className="flex-row items-center mb-3">
            <Text className="text-lg font-semibold text-gray-900 flex-1">
              Add billable time
            </Text>
            <TouchableOpacity onPress={onClose} className="p-1">
              <X size={22} color="#1A1A1A" />
            </TouchableOpacity>
          </View>

          <FlatList
            data={entries}
            keyExtractor={(e) => e.id}
            ListEmptyComponent={
              <View className="px-2 py-6">
                <Text className="text-sm text-gray-400 text-center">
                  No unbilled time entries.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const checked = selected.has(item.id);
              const earn =
                (item.duration_seconds / 3600) * Number(item.hourly_rate ?? 0);
              return (
                <TouchableOpacity
                  onPress={() => toggle(item.id)}
                  className="flex-row items-center px-3 py-3 border-b border-gray-100"
                >
                  <View
                    className={`w-5 h-5 rounded border mr-3 items-center justify-center ${
                      checked
                        ? "bg-primary border-primary"
                        : "bg-white border-gray-300"
                    }`}
                  >
                    {checked && <Check size={14} color="white" />}
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm text-gray-900" numberOfLines={1}>
                      {item.description || "Untitled entry"}
                    </Text>
                    <Text className="text-xs text-gray-500 mt-0.5">
                      {item.project_title} · {formatHours(item.duration_seconds)}
                      {item.hourly_rate
                        ? ` · ${symbol}${earn.toFixed(2)}`
                        : ""}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            }}
            style={{ maxHeight: 360 }}
          />

          <View className="mt-3 pt-3 border-t border-gray-100">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-sm text-gray-600">
                {selected.size} selected · {formatHours(totalSeconds)}
              </Text>
              <Text className="text-sm font-semibold text-gray-900">
                {symbol}
                {totalAmount.toFixed(2)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => onAdd(chosen)}
              disabled={chosen.length === 0}
              className={`rounded-xl py-3 items-center ${
                chosen.length === 0 ? "bg-primary/40" : "bg-primary"
              }`}
            >
              <Text className="text-base text-white font-semibold">
                Add as line items
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function LineItemRow({
  line,
  symbol,
  onChange,
  onRemove,
  canRemove,
}: {
  line: LineItem;
  symbol: string;
  onChange: (field: keyof LineItem, value: string) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const lineTotal =
    (parseFloat(line.quantity) || 0) * (parseFloat(line.unit_price) || 0);
  return (
    <View className="bg-white rounded-2xl p-3 mb-2">
      <View className="flex-row items-start">
        <TextInput
          className="flex-1 bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100"
          placeholder="Description"
          value={line.description}
          onChangeText={(t) => onChange("description", t)}
          multiline
        />
        {canRemove && (
          <TouchableOpacity onPress={onRemove} className="p-2 ml-1">
            <X size={16} color="#9B9B97" />
          </TouchableOpacity>
        )}
      </View>
      <View className="flex-row mt-2 gap-2 items-center">
        <View className="flex-1">
          <Text className="text-xs text-gray-400 mb-1">Qty</Text>
          <TextInput
            className="bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100"
            placeholder="1"
            keyboardType="decimal-pad"
            value={line.quantity}
            onChangeText={(t) => onChange("quantity", t.replace(/[^0-9.]/g, ""))}
          />
        </View>
        <View className="flex-1">
          <Text className="text-xs text-gray-400 mb-1">Unit price</Text>
          <TextInput
            className="bg-surface rounded-lg px-3 py-2 text-base text-gray-900 border border-gray-100"
            placeholder="0.00"
            keyboardType="decimal-pad"
            value={line.unit_price}
            onChangeText={(t) => onChange("unit_price", t.replace(/[^0-9.]/g, ""))}
          />
        </View>
        <View className="flex-1">
          <Text className="text-xs text-gray-400 mb-1">Line total</Text>
          <View className="bg-surface rounded-lg px-3 py-2 border border-gray-100">
            <Text className="text-base text-gray-900">
              {symbol}
              {round2(lineTotal).toFixed(2)}
            </Text>
          </View>
        </View>
      </View>
    </View>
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
    <View className="flex-row items-center justify-between mt-2">
      <Text
        className={`text-sm ${bold ? "font-semibold text-gray-900" : "text-gray-600"}`}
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

function PickerModal({
  visible,
  title,
  items,
  selectedId,
  onClose,
  onSelect,
  clearable,
}: {
  visible: boolean;
  title: string;
  items: Array<{ id: string; label: string; sub?: string | null }>;
  selectedId: string | null;
  onClose: () => void;
  onSelect: (id: string | null) => void;
  clearable?: boolean;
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
          <View className="px-4 pt-4 pb-2 flex-row items-center justify-between">
            <Text className="text-base font-semibold text-gray-900">{title}</Text>
            {clearable && (
              <TouchableOpacity onPress={() => onSelect(null)}>
                <Text className="text-sm text-gray-500">Clear</Text>
              </TouchableOpacity>
            )}
          </View>
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            ItemSeparatorComponent={() => (
              <View className="h-px bg-gray-100 ml-4" />
            )}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => onSelect(item.id)}
                className="px-4 py-3 flex-row items-center justify-between"
              >
                <View className="flex-1">
                  <Text className="text-base text-gray-900">{item.label}</Text>
                  {item.sub && (
                    <Text className="text-xs text-gray-500 mt-0.5">
                      {item.sub}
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

function suggestNextInvoiceNumber(
  existing: Array<{ invoice_number?: string | null }>,
): string {
  let max = 0;
  for (const row of existing) {
    const m = (row.invoice_number ?? "").match(/(\d+)\s*$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return `INV-${String(max + 1).padStart(3, "0")}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function currencySymbol(code: string | null | undefined) {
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
