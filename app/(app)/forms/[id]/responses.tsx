import { useCallback, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Inbox, ChevronRight, User as UserIcon } from "lucide-react-native";
import { supabase } from "../../../../lib/supabase";

type Field = {
  id: string;
  type: string;
  label: string;
  required: boolean;
  kind?: "contact_name" | "contact_email" | "contact_company";
  options?: string[];
};

type Response = {
  id: string;
  contact: {
    name?: string | null;
    email?: string | null;
    company?: string | null;
  };
  responses: Record<string, unknown>;
  submitted_at: string;
  client_id: string | null;
};

export default function FormResponsesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [fields, setFields] = useState<Field[]>([]);
  const [responses, setResponses] = useState<Response[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data: form } = await supabase
      .from("forms")
      .select("fields")
      .eq("id", id)
      .single();
    setFields(Array.isArray((form as any)?.fields) ? (form as any).fields : []);

    const { data: rows } = await supabase
      .from("form_responses")
      .select("id, contact, responses, submitted_at, client_id")
      .eq("form_id", id)
      .order("submitted_at", { ascending: false });
    setResponses((rows as Response[]) ?? []);
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  // Skip showing contact_* fields again in the response detail — they're
  // already in the row header.
  const detailFields = fields.filter((f) => !f.kind);

  return (
    <View className="flex-1 bg-surface">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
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
        {responses.length === 0 ? (
          <View className="bg-white rounded-2xl p-8 items-center mt-2">
            <Inbox size={28} color="#9B9B97" />
            <Text className="text-sm text-gray-500 mt-3 text-center">
              No responses yet.{"\n"}Share the form link to start collecting.
            </Text>
          </View>
        ) : (
          responses.map((r) => {
            const isOpen = expanded === r.id;
            const name =
              r.contact?.name?.trim() || r.contact?.email || "Anonymous";
            return (
              <View
                key={r.id}
                className="bg-white rounded-2xl px-4 py-3 mb-2"
              >
                <TouchableOpacity
                  onPress={() => setExpanded(isOpen ? null : r.id)}
                  className="flex-row items-center"
                >
                  <View className="w-9 h-9 rounded-lg bg-primary/10 items-center justify-center mr-3">
                    <UserIcon size={16} color="#1D9E75" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-base text-gray-900">{name}</Text>
                    <Text className="text-xs text-gray-500 mt-0.5">
                      {new Date(r.submitted_at).toLocaleString()}
                      {r.contact?.company ? ` · ${r.contact.company}` : ""}
                    </Text>
                  </View>
                  <ChevronRight
                    size={16}
                    color="#9B9B97"
                    style={{
                      transform: [{ rotate: isOpen ? "90deg" : "0deg" }],
                    }}
                  />
                </TouchableOpacity>

                {isOpen && (
                  <View className="mt-3 pt-3 border-t border-gray-100">
                    {r.contact?.email && (
                      <View className="mb-2">
                        <Text className="text-xs text-gray-400">Email</Text>
                        <Text className="text-sm text-gray-900">
                          {r.contact.email}
                        </Text>
                      </View>
                    )}
                    {detailFields.map((field) => {
                      const value = r.responses?.[field.id];
                      return (
                        <View key={field.id} className="mb-2">
                          <Text className="text-xs text-gray-400">
                            {field.label}
                          </Text>
                          <Text className="text-sm text-gray-900">
                            {formatValue(value)}
                          </Text>
                        </View>
                      );
                    })}
                    {r.client_id ? (
                      <TouchableOpacity
                        onPress={() =>
                          router.push(`/(app)/clients/${r.client_id}` as any)
                        }
                        className="mt-1"
                      >
                        <Text className="text-xs text-primary font-medium">
                          View client →
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}
