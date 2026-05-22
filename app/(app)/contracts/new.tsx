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
import { ChevronDown, Check, X, BookOpen } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { applyContractPlaceholders } from "../../../lib/contracts";

type Client = { id: string; name: string; company: string | null };
type Project = { id: string; title: string; client_id: string };
type Template = {
  id: string;
  name: string;
  body_markdown: string;
  language: string;
  category: string | null;
  is_system: boolean;
};

const CATEGORY_LABEL: Record<string, string> = {
  design: "Design",
  development: "Development",
  consulting: "Consulting",
  writing: "Writing",
  photography: "Photography",
};

export default function NewContractScreen() {
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [clientId, setClientId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [templateId, setTemplateId] = useState<string | null>(null);

  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      supabase.from("clients").select("id, name, company").order("name"),
      supabase
        .from("projects")
        .select("id, title, client_id")
        .order("created_at", { ascending: false }),
      supabase
        .from("contract_templates")
        .select("id, name, body_markdown, language, category, is_system")
        .order("is_system", { ascending: false })
        .order("name", { ascending: true }),
    ]).then(([c, p, t]) => {
      setClients((c.data as Client[]) ?? []);
      setProjects((p.data as Project[]) ?? []);
      setTemplates((t.data as Template[]) ?? []);
      setLoadingMeta(false);
    });
  }, []);

  const selectedClient = clients.find((c) => c.id === clientId) ?? null;
  const selectedProject = projects.find((p) => p.id === projectId) ?? null;
  const projectsForClient = clientId
    ? projects.filter((p) => p.client_id === clientId)
    : [];

  async function applyTemplate(tpl: Template) {
    setTemplateId(tpl.id);
    setTitle((prev) => prev || tpl.name);

    // Substitute placeholders using the client / business currently picked.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    let business = {
      business_name: null as string | null,
      business_tax_id: null as string | null,
    };
    if (user) {
      const { data: u } = await supabase
        .from("users")
        .select("business_name, full_name, business_tax_id, email")
        .eq("id", user.id)
        .single();
      business = {
        business_name:
          u?.business_name || u?.full_name || u?.email?.split("@")[0] || null,
        business_tax_id: u?.business_tax_id ?? null,
      };
    }

    const filled = applyContractPlaceholders(tpl.body_markdown, {
      business_name: business.business_name,
      business_tax_id: business.business_tax_id,
      client_name: selectedClient?.name ?? "{{client_name}}",
      project_title: selectedProject?.title ?? "{{project_title}}",
      date: new Date().toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    });
    setBody(filled);
  }

  async function handleSave() {
    if (!title.trim()) {
      Alert.alert("Title required", "Give this contract a title.");
      return;
    }
    if (!clientId) {
      Alert.alert("Client required", "Please pick a client.");
      return;
    }
    if (!body.trim()) {
      Alert.alert("Body required", "Pick a template or write the contract body.");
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
      .from("contracts")
      .insert({
        user_id: user.id,
        client_id: clientId,
        project_id: projectId,
        title: title.trim(),
        body_markdown: body,
        status: "draft",
      })
      .select("id")
      .single();
    setSaving(false);
    if (error) {
      Alert.alert("Could not save", error.message);
      return;
    }
    if (data?.id) router.replace(`/(app)/contracts/${data.id}` as any);
  }

  if (loadingMeta) {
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

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <Stack.Screen options={{ title: "New contract" }} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity
          onPress={() => setTemplatePickerOpen(true)}
          className="bg-primary/10 border border-primary/30 rounded-2xl px-4 py-3 mb-3 flex-row items-center"
        >
          <BookOpen size={18} color="#1D9E75" />
          <View className="ml-2 flex-1">
            <Text className="text-sm font-semibold text-gray-900">
              {templateId
                ? templates.find((t) => t.id === templateId)?.name
                : "Pick a contract template"}
            </Text>
            <Text className="text-xs text-gray-600 mt-0.5">
              5 starters covering design, dev, consulting, writing, photography.
              Or skip and write your own.
            </Text>
          </View>
          <Text className="text-sm font-medium text-primary">Browse →</Text>
        </TouchableOpacity>

        <Field label="Title" required>
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="e.g. Brand refresh — Acme Corp"
            value={title}
            onChangeText={setTitle}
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
              {selectedClient?.name ?? "Pick a client"}
            </Text>
            <ChevronDown size={18} color="#9B9B97" />
          </TouchableOpacity>
        </Field>

        {clientId && projectsForClient.length > 0 && (
          <Field label="Project (optional)">
            <TouchableOpacity
              onPress={() => setProjectPickerOpen(true)}
              className="bg-white rounded-xl px-4 py-3 border border-gray-100 flex-row items-center justify-between"
            >
              <Text
                className={`text-base ${selectedProject ? "text-gray-900" : "text-gray-400"}`}
              >
                {selectedProject?.title ?? "(None)"}
              </Text>
              <ChevronDown size={18} color="#9B9B97" />
            </TouchableOpacity>
          </Field>
        )}

        <View className="flex-row items-center justify-between mb-2 mt-2">
          <Text className="text-sm font-medium text-gray-700">Body</Text>
          <TouchableOpacity onPress={() => setPreviewing(!previewing)}>
            <Text className="text-sm text-primary font-medium">
              {previewing ? "Edit" : "Preview"}
            </Text>
          </TouchableOpacity>
        </View>
        {previewing ? (
          <View className="bg-white rounded-xl px-4 py-3 border border-gray-100 mb-3">
            <Text className="text-sm text-gray-700" style={{ lineHeight: 22 }}>
              {body || "(empty)"}
            </Text>
          </View>
        ) : (
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
            placeholder="Pick a template above, or write the contract body in markdown (# heading, **bold**, - list)."
            value={body}
            onChangeText={setBody}
            multiline
            style={{ minHeight: 360, textAlignVertical: "top" }}
          />
        )}

        <Text className="text-xs text-gray-500 mb-4">
          Placeholders like {`{{client_name}}`}, {`{{project_title}}`},{" "}
          {`{{date}}`} are replaced when you apply a template.
        </Text>

        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          className={`rounded-xl py-4 items-center ${
            saving ? "bg-primary/60" : "bg-primary"
          }`}
        >
          <Text className="text-base text-white font-semibold">
            {saving ? "Saving…" : "Save as draft"}
          </Text>
        </TouchableOpacity>
        <Text className="text-xs text-gray-400 text-center mt-2">
          You'll send and share it from the contract detail page.
        </Text>
      </ScrollView>

      <Picker
        visible={clientPickerOpen}
        title="Pick a client"
        items={clients.map((c) => ({
          id: c.id,
          label: c.name,
          sub: c.company,
        }))}
        selectedId={clientId}
        onClose={() => setClientPickerOpen(false)}
        onSelect={(id) => {
          setClientId(id);
          setProjectId(null);
          setClientPickerOpen(false);
        }}
      />
      <Picker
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

      <Modal
        visible={templatePickerOpen}
        animationType="slide"
        onRequestClose={() => setTemplatePickerOpen(false)}
      >
        <View className="flex-1 bg-surface">
          <View className="px-4 py-3 flex-row items-center border-b border-gray-100 bg-white">
            <Text className="text-lg font-semibold text-gray-900 flex-1">
              Pick a contract template
            </Text>
            <TouchableOpacity onPress={() => setTemplatePickerOpen(false)}>
              <X size={22} color="#1A1A1A" />
            </TouchableOpacity>
          </View>
          <FlatList
            data={templates}
            keyExtractor={(t) => t.id}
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
                    {item.is_system ? "Starter · " : ""}
                    {item.category
                      ? CATEGORY_LABEL[item.category] ?? item.category
                      : "Custom"}
                    {" · "}
                    {item.language.toUpperCase()}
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
    <View className="mb-3">
      <Text className="text-sm font-medium text-gray-700 mb-2">
        {label}
        {required && <Text className="text-red-500"> *</Text>}
      </Text>
      {children}
    </View>
  );
}

function Picker({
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
  items: { id: string; label: string; sub?: string | null }[];
  selectedId: string | null;
  clearable?: boolean;
  onClose: () => void;
  onSelect: (id: string | null) => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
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
              <View className="flex-1">
                <Text className="text-base text-gray-900">{item.label}</Text>
                {item.sub && (
                  <Text className="text-xs text-gray-500 mt-0.5">
                    {item.sub}
                  </Text>
                )}
              </View>
              {selectedId === item.id && <Check size={18} color="#1D9E75" />}
            </TouchableOpacity>
          )}
        />
      </View>
    </Modal>
  );
}
