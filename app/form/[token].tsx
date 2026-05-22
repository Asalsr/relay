import { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { CheckCircle2 } from "lucide-react-native";
import { apiUrl } from "../../lib/api";

type FieldType =
  | "short_text"
  | "long_text"
  | "email"
  | "phone"
  | "date"
  | "select"
  | "checkbox";

type Field = {
  id: string;
  type: FieldType;
  label: string;
  required: boolean;
  kind?: "contact_name" | "contact_email" | "contact_company";
  options?: string[];
};

type PublicForm = {
  title: string;
  description: string | null;
  fields: Field[];
  branding: {
    business_name: string | null;
    brand_color: string | null;
    white_label: boolean;
  };
};

export default function PublicFormScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [values, setValues] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(
        apiUrl(`/api/forms/${encodeURIComponent(String(token))}`),
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as PublicForm;
      setForm(data);
    } catch (e: any) {
      setError(e?.message ?? "Could not load form");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  function update(fieldId: string, value: any) {
    setValues((prev) => ({ ...prev, [fieldId]: value }));
  }

  async function handleSubmit() {
    if (!form || !token) return;
    for (const field of form.fields) {
      if (field.required) {
        const v = values[field.id];
        if (
          v === undefined ||
          v === null ||
          (typeof v === "string" && v.trim() === "") ||
          (field.type === "checkbox" && !v)
        ) {
          Alert.alert("Missing required field", field.label || "A field");
          return;
        }
      }
      if (field.type === "email" && values[field.id]) {
        if (!/^\S+@\S+\.\S+$/.test(String(values[field.id]))) {
          Alert.alert("Invalid email", field.label || "Email field");
          return;
        }
      }
    }
    setSubmitting(true);
    try {
      const res = await fetch(
        apiUrl(`/api/forms/${encodeURIComponent(String(token))}/submit`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      setSubmitted(true);
    } catch (e: any) {
      Alert.alert("Could not submit", e?.message ?? "Network error");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (error || !form) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-6">
        <Text className="text-base text-gray-700 text-center">
          {error ?? "Form not found"}
        </Text>
      </View>
    );
  }

  const accent = form.branding.brand_color || "#1D9E75";

  if (submitted) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-6">
        <View
          className="w-16 h-16 rounded-full items-center justify-center mb-4"
          style={{ backgroundColor: `${accent}22` }}
        >
          <CheckCircle2 size={32} color={accent} />
        </View>
        <Text className="text-2xl font-semibold text-gray-900 text-center">
          Thanks!
        </Text>
        <Text className="text-sm text-gray-500 text-center mt-2">
          Your response has been sent
          {form.branding.business_name
            ? ` to ${form.branding.business_name}`
            : ""}
          . They'll be in touch shortly.
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
    >
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        {form.branding.business_name ? (
          <Text className="text-xs text-gray-500 mb-1">
            {form.branding.business_name}
          </Text>
        ) : null}
        <Text className="text-2xl font-semibold text-gray-900 mb-2">
          {form.title}
        </Text>
        {form.description ? (
          <Text className="text-sm text-gray-600 mb-5">
            {form.description}
          </Text>
        ) : null}

        {form.fields.map((field) => (
          <View key={field.id} className="mb-4">
            <Text className="text-xs text-gray-500 mb-1">
              {field.label || "Question"}
              {field.required ? " *" : ""}
            </Text>
            {field.type === "long_text" ? (
              <TextInput
                value={values[field.id] ?? ""}
                onChangeText={(v) => update(field.id, v)}
                multiline
                textAlignVertical="top"
                placeholderTextColor="#9B9B97"
                className="bg-white rounded-xl px-3 py-3 text-base text-gray-900 min-h-[100px]"
              />
            ) : field.type === "select" ? (
              <View className="gap-2">
                {(field.options ?? []).map((opt, idx) => {
                  const picked = values[field.id] === opt;
                  return (
                    <TouchableOpacity
                      key={`${idx}-${opt}`}
                      onPress={() => update(field.id, opt)}
                      className={`rounded-xl border px-3 py-2.5 ${
                        picked ? "border-2" : "border border-gray-100"
                      } bg-white`}
                      style={picked ? { borderColor: accent } : undefined}
                    >
                      <Text className="text-sm text-gray-900">
                        {opt || `Option ${idx + 1}`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : field.type === "checkbox" ? (
              <TouchableOpacity
                onPress={() => update(field.id, !values[field.id])}
                className="bg-white rounded-xl px-3 py-3 flex-row items-center"
              >
                <View
                  className="w-5 h-5 rounded mr-3 items-center justify-center"
                  style={{
                    backgroundColor: values[field.id] ? accent : "#FFFFFF",
                    borderWidth: 1,
                    borderColor: values[field.id] ? accent : "#D1D5DB",
                  }}
                >
                  {values[field.id] && (
                    <Text className="text-white text-xs">✓</Text>
                  )}
                </View>
                <Text className="text-sm text-gray-900 flex-1">
                  {field.label || "Yes"}
                </Text>
              </TouchableOpacity>
            ) : (
              <TextInput
                value={values[field.id] ?? ""}
                onChangeText={(v) => update(field.id, v)}
                keyboardType={
                  field.type === "email"
                    ? "email-address"
                    : field.type === "phone"
                      ? "phone-pad"
                      : "default"
                }
                autoCapitalize={field.type === "email" ? "none" : "sentences"}
                autoCorrect={false}
                placeholderTextColor="#9B9B97"
                className="bg-white rounded-xl px-3 py-3 text-base text-gray-900"
              />
            )}
          </View>
        ))}

        <TouchableOpacity
          onPress={handleSubmit}
          disabled={submitting}
          className="rounded-2xl py-4 items-center mt-2"
          style={{
            backgroundColor: submitting ? `${accent}99` : accent,
          }}
        >
          {submitting ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className="text-white text-base font-semibold">Send</Text>
          )}
        </TouchableOpacity>

        {!form.branding.white_label && (
          <Text className="text-xs text-gray-400 text-center mt-6">
            Built with Relay
          </Text>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
