import { useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { supabase } from "../../../lib/supabase";

const AVATAR_COLORS = ["#1D9E75", "#3B82F6", "#F59E0B", "#EF4444", "#8B5CF6", "#EC4899"];

const PORTAL_LANGUAGES: { code: "en" | "it" | "sv" | "fa"; label: string }[] = [
  { code: "en", label: "English" },
  { code: "it", label: "Italiano" },
  { code: "sv", label: "Svenska" },
  { code: "fa", label: "فارسی" },
];

export default function NewClientScreen() {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [color, setColor] = useState(AVATAR_COLORS[0]);
  const [language, setLanguage] = useState<"en" | "it" | "sv" | "fa">("en");
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [saving, setSaving] = useState(false);

  function addTagFromDraft() {
    const cleaned = tagDraft
      .trim()
      .toLowerCase()
      .replace(/[,\s]+$/, "");
    if (!cleaned) return;
    if (tags.includes(cleaned)) {
      setTagDraft("");
      return;
    }
    setTags((prev) => [...prev, cleaned]);
    setTagDraft("");
  }

  async function handleSave() {
    if (!name.trim()) {
      Alert.alert("Name required", "Please enter a name for the client.");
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
      .from("clients")
      .insert({
        user_id: user.id,
        name: name.trim(),
        email: email.trim() || null,
        company: company.trim() || null,
        phone: phone.trim() || null,
        notes: notes.trim() || null,
        avatar_color: color,
        language,
        tags,
      })
      .select("id")
      .single();
    setSaving(false);
    if (error) {
      Alert.alert("Could not save", error.message);
      return;
    }
    if (data?.id) {
      router.replace(`/(app)/clients/${data.id}`);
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
        <Field label="Name" required>
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Jane Smith"
            value={name}
            onChangeText={setName}
            autoFocus
          />
        </Field>

        <Field label="Email">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="jane@example.com"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Field>

        <Field label="Company">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Acme Inc."
            value={company}
            onChangeText={setCompany}
          />
        </Field>

        <Field label="Phone">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="+1 555 555 5555"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
        </Field>

        <Field label="Notes">
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Anything to remember about this client"
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={4}
            style={{ minHeight: 96, textAlignVertical: "top" }}
          />
        </Field>

        <Field label="Tags">
          {tags.length > 0 && (
            <View className="flex-row flex-wrap gap-2 mb-2">
              {tags.map((tag) => (
                <TouchableOpacity
                  key={tag}
                  onPress={() =>
                    setTags((prev) => prev.filter((t) => t !== tag))
                  }
                  className="px-3 py-1 rounded-full bg-primary/10 flex-row items-center"
                >
                  <Text className="text-xs font-medium text-primary">
                    {tag}
                  </Text>
                  <Text className="text-xs text-primary ml-1">×</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <TextInput
            className="bg-white rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
            placeholder="Add a tag (retainer, vip, remote…)"
            value={tagDraft}
            onChangeText={(v) => {
              if (v.endsWith(",") || v.endsWith(" ")) {
                setTagDraft(v);
                setTimeout(addTagFromDraft, 0);
              } else {
                setTagDraft(v);
              }
            }}
            onSubmitEditing={addTagFromDraft}
            onBlur={addTagFromDraft}
            autoCapitalize="none"
            returnKeyType="done"
          />
        </Field>

        <Text className="text-sm font-medium text-gray-700 mb-2 mt-2">
          {t("portalLanguage.label")}
        </Text>
        <Text className="text-xs text-gray-500 mb-2">
          {t("portalLanguage.hint")}
        </Text>
        <View className="flex-row flex-wrap gap-2 mb-6">
          {PORTAL_LANGUAGES.map((opt) => {
            const selected = language === opt.code;
            return (
              <TouchableOpacity
                key={opt.code}
                onPress={() => setLanguage(opt.code)}
                className={`px-3 py-2 rounded-xl border ${
                  selected
                    ? "bg-primary border-primary"
                    : "bg-white border-gray-200"
                }`}
              >
                <Text
                  className={`text-sm font-medium ${selected ? "text-white" : "text-gray-700"}`}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text className="text-sm font-medium text-gray-700 mb-2 mt-2">
          Avatar color
        </Text>
        <View className="flex-row gap-2 mb-8">
          {AVATAR_COLORS.map((c) => (
            <TouchableOpacity
              key={c}
              onPress={() => setColor(c)}
              className="w-10 h-10 rounded-full items-center justify-center"
              style={{
                backgroundColor: c,
                borderWidth: color === c ? 3 : 0,
                borderColor: "#1A1A1A",
              }}
            />
          ))}
        </View>

        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          className={`rounded-xl py-4 items-center ${saving ? "bg-primary/60" : "bg-primary"}`}
        >
          <Text className="text-white font-semibold text-base">
            {saving ? "Saving..." : "Save client"}
          </Text>
        </TouchableOpacity>
      </ScrollView>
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
