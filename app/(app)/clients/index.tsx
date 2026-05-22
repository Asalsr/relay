import { useCallback, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Plus, Search, Users } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type Client = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  avatar_color: string | null;
  tags: string[] | null;
};

export default function ClientsScreen() {
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("clients")
      .select("id, name, company, email, avatar_color, tags")
      .order("name", { ascending: true });
    if (error) {
      console.error("[ClientsScreen] load failed", error);
      setClients([]);
    } else {
      setClients((data ?? []) as Client[]);
    }
    setLoading(false);
  }, []);

  // All unique tags across the user's clients, sorted by frequency.
  const tagCounts = clients.reduce((acc, c) => {
    for (const t of c.tags ?? []) acc.set(t, (acc.get(t) ?? 0) + 1);
    return acc;
  }, new Map<string, number>());
  const allTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const filtered = clients.filter((c) => {
    if (activeTag && !(c.tags ?? []).includes(activeTag)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.company ?? "").toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q) ||
        (c.tags ?? []).some((t) => t.includes(q))
      );
    }
    return true;
  });

  return (
    <View className="flex-1 bg-surface">
      {clients.length > 0 && (
        <View className="px-4 pt-4 pb-2 bg-surface">
          <View className="flex-row items-center bg-white rounded-xl px-3 py-2.5 border border-gray-100">
            <Search size={16} color="#9B9B97" />
            <TextInput
              className="flex-1 ml-2 text-base text-gray-900"
              placeholder="Search clients"
              placeholderTextColor="#9B9B97"
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          {allTags.length > 0 && (
            <View className="flex-row flex-wrap gap-2 mt-3">
              <TouchableOpacity
                onPress={() => setActiveTag(null)}
                className={`px-3 py-1 rounded-full ${
                  !activeTag ? "bg-primary" : "bg-white border border-gray-100"
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    !activeTag ? "text-white" : "text-gray-700"
                  }`}
                >
                  All
                </Text>
              </TouchableOpacity>
              {allTags.map((tag) => (
                <TouchableOpacity
                  key={tag}
                  onPress={() => setActiveTag(tag === activeTag ? null : tag)}
                  className={`px-3 py-1 rounded-full ${
                    activeTag === tag
                      ? "bg-primary"
                      : "bg-white border border-gray-100"
                  }`}
                >
                  <Text
                    className={`text-xs font-medium ${
                      activeTag === tag ? "text-white" : "text-gray-700"
                    }`}
                  >
                    {tag}
                    <Text
                      className={
                        activeTag === tag ? "text-white/70" : "text-gray-400"
                      }
                    >
                      {" "}
                      · {tagCounts.get(tag)}
                    </Text>
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      )}

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#1D9E75" />
        </View>
      ) : filtered.length === 0 ? (
        <EmptyState hasClients={clients.length > 0} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 96 }}
          ItemSeparatorComponent={() => <View className="h-2" />}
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
          renderItem={({ item }) => <ClientRow client={item} />}
        />
      )}

      <TouchableOpacity
        onPress={() => router.push("/(app)/clients/new")}
        className="absolute bottom-6 right-6 bg-primary w-14 h-14 rounded-full items-center justify-center shadow-lg"
        style={{ elevation: 4 }}
      >
        <Plus size={26} color="white" />
      </TouchableOpacity>
    </View>
  );
}

function ClientRow({ client }: { client: Client }) {
  const initial = client.name.charAt(0).toUpperCase() || "?";
  const color = client.avatar_color || "#1D9E75";
  return (
    <TouchableOpacity
      onPress={() => router.push(`/(app)/clients/${client.id}`)}
      className="bg-white rounded-2xl px-4 py-3 flex-row items-center"
    >
      <View
        className="w-10 h-10 rounded-full items-center justify-center mr-3"
        style={{ backgroundColor: color }}
      >
        <Text className="text-white font-semibold text-base">{initial}</Text>
      </View>
      <View className="flex-1">
        <Text className="text-base font-medium text-gray-900">{client.name}</Text>
        {(client.company || client.email) && (
          <Text className="text-sm text-gray-500 mt-0.5" numberOfLines={1}>
            {client.company || client.email}
          </Text>
        )}
        {client.tags && client.tags.length > 0 && (
          <View className="flex-row flex-wrap gap-1 mt-1.5">
            {client.tags.slice(0, 3).map((t) => (
              <View
                key={t}
                className="px-2 py-0.5 rounded-full bg-primary/10"
              >
                <Text className="text-xs text-primary font-medium">{t}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

function EmptyState({ hasClients }: { hasClients: boolean }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <View className="w-16 h-16 rounded-full bg-white items-center justify-center mb-4">
        <Users size={28} color="#1D9E75" />
      </View>
      <Text className="text-base font-medium text-gray-900 mb-1">
        {hasClients ? "No matches" : "No clients yet"}
      </Text>
      <Text className="text-sm text-gray-500 text-center">
        {hasClients
          ? "Try a different search."
          : "Tap the + button to add your first client."}
      </Text>
    </View>
  );
}
