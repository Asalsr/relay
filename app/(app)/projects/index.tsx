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
import { Plus, Search, FolderKanban } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type Project = {
  id: string;
  title: string;
  status: string;
  budget: number | null;
  currency: string | null;
  clients: { name: string; avatar_color: string | null } | null;
};

const STATUS_FILTERS = ["all", "active", "paused", "completed"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

export default function ProjectsScreen() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("projects")
      .select("id, title, status, budget, currency, clients(name, avatar_color)")
      .order("created_at", { ascending: false });
    if (error) console.error("[ProjectsScreen] load failed", error);
    setProjects((data as unknown as Project[]) ?? []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const filtered = projects.filter((p) => {
    if (filter !== "all" && p.status !== filter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      (p.clients?.name ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <View className="flex-1 bg-surface">
      {projects.length > 0 && (
        <View className="px-4 pt-4 pb-2">
          <View className="flex-row items-center bg-white rounded-xl px-3 py-2.5 border border-gray-100 mb-3">
            <Search size={16} color="#9B9B97" />
            <TextInput
              className="flex-1 ml-2 text-base text-gray-900"
              placeholder="Search projects"
              placeholderTextColor="#9B9B97"
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View className="flex-row gap-2">
            {STATUS_FILTERS.map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-full ${
                  filter === f ? "bg-primary" : "bg-white border border-gray-100"
                }`}
              >
                <Text
                  className={`text-xs font-medium capitalize ${
                    filter === f ? "text-white" : "text-gray-600"
                  }`}
                >
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#1D9E75" />
        </View>
      ) : filtered.length === 0 ? (
        <EmptyState hasProjects={projects.length > 0} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 96,
          }}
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
          renderItem={({ item }) => <ProjectRow project={item} />}
        />
      )}

      <TouchableOpacity
        onPress={() => router.push("/(app)/projects/new")}
        className="absolute bottom-6 right-6 bg-primary w-14 h-14 rounded-full items-center justify-center shadow-lg"
        style={{ elevation: 4 }}
      >
        <Plus size={26} color="white" />
      </TouchableOpacity>
    </View>
  );
}

function ProjectRow({ project }: { project: Project }) {
  const color = project.clients?.avatar_color || "#1D9E75";
  return (
    <TouchableOpacity
      onPress={() => router.push(`/(app)/projects/${project.id}`)}
      className="bg-white rounded-2xl px-4 py-3 flex-row items-center"
    >
      <View
        className="w-10 h-10 rounded-lg items-center justify-center mr-3"
        style={{ backgroundColor: `${color}22` }}
      >
        <FolderKanban size={20} color={color} />
      </View>
      <View className="flex-1">
        <Text className="text-base font-medium text-gray-900" numberOfLines={1}>
          {project.title}
        </Text>
        <Text className="text-sm text-gray-500 mt-0.5" numberOfLines={1}>
          {project.clients?.name ?? "—"}
        </Text>
      </View>
      <StatusBadge status={project.status} />
    </TouchableOpacity>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "active"
      ? "#1D9E75"
      : status === "paused"
        ? "#F59E0B"
        : status === "completed"
          ? "#3B82F6"
          : "#9B9B97";
  return (
    <View
      className="px-2 py-0.5 rounded-full"
      style={{ backgroundColor: `${color}22` }}
    >
      <Text
        className="text-xs font-medium capitalize"
        style={{ color }}
      >
        {status}
      </Text>
    </View>
  );
}

function EmptyState({ hasProjects }: { hasProjects: boolean }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <View className="w-16 h-16 rounded-full bg-white items-center justify-center mb-4">
        <FolderKanban size={28} color="#1D9E75" />
      </View>
      <Text className="text-base font-medium text-gray-900 mb-1">
        {hasProjects ? "No matches" : "No projects yet"}
      </Text>
      <Text className="text-sm text-gray-500 text-center">
        {hasProjects
          ? "Try a different search or filter."
          : "Tap the + button to start your first project."}
      </Text>
    </View>
  );
}
