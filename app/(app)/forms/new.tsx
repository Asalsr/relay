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
  ActivityIndicator,
} from "react-native";
import { router } from "expo-router";
import { supabase } from "../../../lib/supabase";

// Starter fields most freelancers want on a kickoff intake form.
const STARTER_FIELDS = [
  {
    id: "name",
    type: "short_text",
    label: "Your name",
    required: true,
    kind: "contact_name",
  },
  {
    id: "email",
    type: "email",
    label: "Email",
    required: true,
    kind: "contact_email",
  },
  {
    id: "company",
    type: "short_text",
    label: "Company (optional)",
    required: false,
    kind: "contact_company",
  },
  {
    id: "scope",
    type: "long_text",
    label: "What are you trying to build?",
    required: true,
  },
  {
    id: "budget",
    type: "short_text",
    label: "Rough budget range",
    required: false,
  },
  {
    id: "timeline",
    type: "short_text",
    label: "Ideal timeline",
    required: false,
  },
];

export default function NewFormScreen() {
  const [title, setTitle] = useState("New client intake");
  const [description, setDescription] = useState(
    "A few quick questions so I can scope your project properly.",
  );
  const [saving, setSaving] = useState(false);

  async function handleCreate() {
    if (!title.trim()) {
      Alert.alert("Title required", "Give the form a short title.");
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
      .from("forms")
      .insert({
        user_id: user.id,
        title: title.trim(),
        description: description.trim() || null,
        fields: STARTER_FIELDS,
      })
      .select("id")
      .single();
    setSaving(false);
    if (error || !data) {
      Alert.alert("Could not create form", error?.message ?? "Try again.");
      return;
    }
    router.replace(`/(app)/forms/${data.id}` as any);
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
          Title
        </Text>
        <View className="bg-white rounded-2xl px-4 py-3 mb-4">
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. New client intake"
            placeholderTextColor="#9B9B97"
            className="text-base text-gray-900"
          />
        </View>

        <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
          Short description (shown to clients)
        </Text>
        <View className="bg-white rounded-2xl px-4 py-3 mb-6">
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="One sentence about what this form is for."
            placeholderTextColor="#9B9B97"
            multiline
            textAlignVertical="top"
            className="text-base text-gray-900 min-h-[60px]"
          />
        </View>

        <View className="bg-white rounded-2xl px-4 py-3 mb-6">
          <Text className="text-xs font-medium text-gray-700 mb-1">
            Starter questions
          </Text>
          <Text className="text-xs text-gray-500">
            We'll pre-fill 6 common fields (name, email, company, scope,
            budget, timeline). You can add, remove, or reorder them on the
            next screen before publishing.
          </Text>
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
    </KeyboardAvoidingView>
  );
}
