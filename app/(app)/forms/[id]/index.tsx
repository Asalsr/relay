import { useCallback, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  Platform,
  Switch,
} from "react-native";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import {
  Copy,
  Trash2,
  Plus,
  ExternalLink,
  Save,
  ChevronUp,
  ChevronDown,
  Inbox,
} from "lucide-react-native";
import { supabase } from "../../../../lib/supabase";
import { apiUrl } from "../../../../lib/api";
import { copyToClipboard } from "../../../../lib/clipboard";

type FieldType =
  | "short_text"
  | "long_text"
  | "email"
  | "phone"
  | "date"
  | "select"
  | "checkbox";

type FieldKind = "contact_name" | "contact_email" | "contact_company";

type Field = {
  id: string;
  type: FieldType;
  label: string;
  required: boolean;
  kind?: FieldKind;
  options?: string[];
};

type FormRecord = {
  id: string;
  title: string;
  description: string | null;
  fields: Field[];
  share_token: string;
  is_published: boolean;
};

const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  short_text: "Short text",
  long_text: "Paragraph",
  email: "Email",
  phone: "Phone",
  date: "Date",
  select: "Single select",
  checkbox: "Checkbox",
};

export default function FormDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [form, setForm] = useState<FormRecord | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState<Field[]>([]);
  const [responseCount, setResponseCount] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from("forms")
      .select(
        "id, title, description, fields, share_token, is_published",
      )
      .eq("id", id)
      .single();
    if (error) console.error("[FormDetail] load failed", error);
    const f = (data as unknown as FormRecord) ?? null;
    setForm(f);
    setTitle(f?.title ?? "");
    setDescription(f?.description ?? "");
    setFields(Array.isArray(f?.fields) ? f.fields : []);
    setDirty(false);

    if (f) {
      const { count } = await supabase
        .from("form_responses")
        .select("id", { count: "exact", head: true })
        .eq("form_id", f.id);
      setResponseCount(count ?? 0);
    }
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function crossAlert(t: string, m: string) {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${t}\n\n${m}`);
    } else {
      Alert.alert(t, m);
    }
  }

  function webConfirm(msg: string): boolean {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      return window.confirm(msg);
    }
    return true;
  }

  async function handleSave() {
    if (!form) return;
    if (!title.trim()) {
      crossAlert("Title required", "Give the form a short title.");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("forms")
      .update({
        title: title.trim(),
        description: description.trim() || null,
        fields,
        updated_at: new Date().toISOString(),
      })
      .eq("id", form.id);
    setBusy(false);
    if (error) {
      crossAlert("Could not save", error.message);
      return;
    }
    setDirty(false);
  }

  async function togglePublished(next: boolean) {
    if (!form) return;
    if (next && !fields.length) {
      crossAlert(
        "Add at least one field",
        "Forms need at least one question before you can publish them.",
      );
      return;
    }
    const { error } = await supabase
      .from("forms")
      .update({
        is_published: next,
        updated_at: new Date().toISOString(),
      })
      .eq("id", form.id);
    if (error) {
      crossAlert("Could not update", error.message);
      return;
    }
    setForm({ ...form, is_published: next });
  }

  async function handleDelete() {
    if (!form) return;
    const ok = webConfirm(
      `Delete "${form.title}"? Any responses will be removed too. This cannot be undone.`,
    );
    if (!ok) return;
    const { error } = await supabase.from("forms").delete().eq("id", form.id);
    if (error) {
      crossAlert("Could not delete", error.message);
      return;
    }
    router.back();
  }

  function addField(type: FieldType) {
    setFields((prev) => [
      ...prev,
      {
        id: randomId(),
        type,
        label: "",
        required: false,
        options: type === "select" ? [""] : undefined,
      },
    ]);
    setDirty(true);
  }

  function updateField(fieldId: string, patch: Partial<Field>) {
    setFields((prev) =>
      prev.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
    );
    setDirty(true);
  }

  function removeField(fieldId: string) {
    setFields((prev) => prev.filter((f) => f.id !== fieldId));
    setDirty(true);
  }

  function moveField(fieldId: string, dir: -1 | 1) {
    setFields((prev) => {
      const i = prev.findIndex((f) => f.id === fieldId);
      if (i < 0) return prev;
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = prev.slice();
      const [it] = next.splice(i, 1);
      next.splice(j, 0, it);
      return next;
    });
    setDirty(true);
  }

  const publicUrl = form ? apiUrl(`/form/${form.share_token}`) : null;

  async function handleCopy() {
    if (!publicUrl) return;
    const ok = await copyToClipboard(publicUrl);
    Alert.alert(ok ? "Copied" : "Form link", publicUrl);
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (!form) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <Text className="text-gray-500">Form not found.</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-surface">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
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
      >
        <View className="bg-white rounded-2xl px-4 py-4 mb-3">
          <Text className="text-xs text-gray-400 mb-1">Title</Text>
          <TextInput
            value={title}
            onChangeText={(v) => {
              setTitle(v);
              setDirty(true);
            }}
            placeholder="Form title"
            placeholderTextColor="#9B9B97"
            className="text-base font-semibold text-gray-900 py-1"
          />
          <Text className="text-xs text-gray-400 mt-3 mb-1">
            Description (optional)
          </Text>
          <TextInput
            value={description}
            onChangeText={(v) => {
              setDescription(v);
              setDirty(true);
            }}
            placeholder="One sentence shown above the form."
            placeholderTextColor="#9B9B97"
            multiline
            textAlignVertical="top"
            className="text-sm text-gray-900 py-1 min-h-[40px]"
          />
        </View>

        <View className="bg-white rounded-2xl px-4 py-3 mb-3 flex-row items-center">
          <View className="flex-1">
            <Text className="text-sm font-medium text-gray-900">
              {form.is_published ? "Published" : "Draft"}
            </Text>
            <Text className="text-xs text-gray-500 mt-0.5">
              {form.is_published
                ? "Anyone with the link can submit."
                : "The public link is disabled until you publish."}
            </Text>
          </View>
          <Switch
            value={form.is_published}
            onValueChange={togglePublished}
            trackColor={{ false: "#E5E7EB", true: "#1D9E75" }}
          />
        </View>

        {form.is_published && publicUrl && (
          <View className="bg-white rounded-2xl px-4 py-3 mb-3">
            <Text className="text-xs text-gray-400 uppercase tracking-wider mb-2">
              Public link
            </Text>
            <Text className="text-sm text-primary mb-3" numberOfLines={1}>
              {publicUrl}
            </Text>
            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={handleCopy}
                className="flex-1 bg-primary rounded-xl py-2.5 flex-row items-center justify-center"
              >
                <Copy size={14} color="white" />
                <Text className="text-white text-sm font-medium ml-1.5">
                  Copy link
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => Linking.openURL(publicUrl)}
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
          onPress={() => router.push(`/(app)/forms/${form.id}/responses` as any)}
          className="bg-white rounded-2xl px-4 py-3 mb-3 flex-row items-center"
        >
          <Inbox size={18} color="#1D9E75" />
          <View className="ml-3 flex-1">
            <Text className="text-base text-gray-900">Responses</Text>
            <Text className="text-xs text-gray-500 mt-0.5">
              {responseCount}{" "}
              {responseCount === 1 ? "submission" : "submissions"}
            </Text>
          </View>
          <Text className="text-sm text-gray-400">›</Text>
        </TouchableOpacity>

        <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 px-1">
          Fields
        </Text>
        {fields.map((field, i) => (
          <View
            key={field.id}
            className="bg-white rounded-2xl px-4 py-3 mb-2"
          >
            <View className="flex-row items-center mb-2">
              <Text className="text-xs text-gray-400 flex-1">
                {FIELD_TYPE_LABELS[field.type]}
                {field.kind ? ` · ${field.kind}` : ""}
              </Text>
              <TouchableOpacity
                onPress={() => moveField(field.id, -1)}
                disabled={i === 0}
                className="p-1"
              >
                <ChevronUp
                  size={16}
                  color={i === 0 ? "#E5E7EB" : "#9B9B97"}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => moveField(field.id, 1)}
                disabled={i === fields.length - 1}
                className="p-1"
              >
                <ChevronDown
                  size={16}
                  color={i === fields.length - 1 ? "#E5E7EB" : "#9B9B97"}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => removeField(field.id)}
                className="p-1 ml-1"
              >
                <Trash2 size={14} color="#9B9B97" />
              </TouchableOpacity>
            </View>
            <TextInput
              value={field.label}
              onChangeText={(v) => updateField(field.id, { label: v })}
              placeholder="Question (e.g. What's your timeline?)"
              placeholderTextColor="#9B9B97"
              className="text-sm text-gray-900 py-1"
            />
            {field.type === "select" && (
              <View className="mt-2">
                {(field.options ?? []).map((opt, idx) => (
                  <View
                    key={idx}
                    className="flex-row items-center gap-2 mb-1"
                  >
                    <TextInput
                      value={opt}
                      onChangeText={(v) => {
                        const next = (field.options ?? []).slice();
                        next[idx] = v;
                        updateField(field.id, { options: next });
                      }}
                      placeholder={`Option ${idx + 1}`}
                      placeholderTextColor="#9B9B97"
                      className="flex-1 text-sm text-gray-900 bg-gray-50 rounded-lg px-3 py-2"
                    />
                    <TouchableOpacity
                      onPress={() => {
                        const next = (field.options ?? []).slice();
                        next.splice(idx, 1);
                        updateField(field.id, {
                          options: next.length ? next : [""],
                        });
                      }}
                    >
                      <Trash2 size={14} color="#9B9B97" />
                    </TouchableOpacity>
                  </View>
                ))}
                <TouchableOpacity
                  onPress={() =>
                    updateField(field.id, {
                      options: [...(field.options ?? []), ""],
                    })
                  }
                  className="flex-row items-center mt-1"
                >
                  <Plus size={12} color="#1D9E75" />
                  <Text className="ml-1 text-xs text-primary font-medium">
                    Add option
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            <View className="flex-row items-center mt-2">
              <Text className="text-xs text-gray-500 flex-1">Required</Text>
              <Switch
                value={field.required}
                onValueChange={(v) => updateField(field.id, { required: v })}
                trackColor={{ false: "#E5E7EB", true: "#1D9E75" }}
              />
            </View>
          </View>
        ))}

        <View className="bg-white rounded-2xl px-4 py-3 mb-3">
          <Text className="text-xs text-gray-400 uppercase tracking-wider mb-2">
            Add field
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {(Object.keys(FIELD_TYPE_LABELS) as FieldType[]).map((t) => (
              <TouchableOpacity
                key={t}
                onPress={() => addField(t)}
                className="bg-gray-50 rounded-lg px-3 py-1.5"
              >
                <Text className="text-xs text-gray-700">
                  + {FIELD_TYPE_LABELS[t]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <TouchableOpacity
          onPress={handleSave}
          disabled={busy || !dirty}
          className={`rounded-2xl py-3.5 flex-row items-center justify-center mb-2 ${
            !dirty || busy ? "bg-primary/40" : "bg-primary"
          }`}
        >
          <Save size={16} color="white" />
          <Text className="ml-2 text-white text-base font-semibold">
            {busy ? "Saving…" : dirty ? "Save changes" : "Saved"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleDelete}
          className="bg-white rounded-2xl py-3 flex-row items-center justify-center"
        >
          <Trash2 size={16} color="#E24B4A" />
          <Text className="ml-2 text-sm text-rose-600 font-medium">
            Delete form
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function randomId(): string {
  const g: any = globalThis;
  if (g?.crypto?.randomUUID) return g.crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2, 10)}`;
}
