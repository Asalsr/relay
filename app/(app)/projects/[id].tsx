import { useCallback, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Stack, router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Pencil, Mail, Calendar, Wallet, User, Trash2, Sparkles } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { apiUrl } from "../../../lib/api";
import UpdateFeed from "../../../components/UpdateFeed";
import PostUpdateSheet from "../../../components/PostUpdateSheet";
import FilesList from "../../../components/FilesList";
import MessagesThread from "../../../components/MessagesThread";
import MilestoneTracker from "../../../components/MilestoneTracker";
import TimeTracker from "../../../components/TimeTracker";
import TasksList from "../../../components/TasksList";

type Project = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  status: string;
  budget: number | null;
  currency: string | null;
  start_date: string | null;
  end_date: string | null;
  hourly_rate: number | null;
  billing_type: string | null;
  client_id: string;
  clients: {
    id: string;
    name: string;
    email: string | null;
    avatar_color: string | null;
  } | null;
};

const TABS = ["Updates", "Tasks", "Files", "Time", "Messages", "Info"] as const;
type Tab = (typeof TABS)[number];

export default function ProjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>("Updates");
  const [postSheetOpen, setPostSheetOpen] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from("projects")
      .select(
        "id, user_id, title, description, status, budget, currency, start_date, end_date, hourly_rate, billing_type, client_id, clients(id, name, email, avatar_color)",
      )
      .eq("id", id)
      .single();
    if (error) console.error("[ProjectDetail] load failed", error);
    setProject((data as unknown as Project) ?? null);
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

  if (!project) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-500 text-center">
          Project not found.
        </Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: project.title,
          headerRight: () => (
            <View className="flex-row items-center">
              {__DEV__ && (
                <TouchableOpacity
                  onPress={async () => {
                    try {
                      const res = await fetch(
                        apiUrl(
                          `/api/projects/${project.id}/generate-summary`,
                        ),
                        { method: "POST" },
                      );
                      const body = await res.json();
                      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
                      Alert.alert(
                        body.skipped ? "Skipped" : "Generated",
                        body.message ||
                          `AI summary generated — review it on the dashboard.`,
                      );
                    } catch (e: any) {
                      Alert.alert("Failed", e?.message ?? "Unknown error");
                    }
                  }}
                  className="px-2"
                >
                  <Sparkles size={20} color="#1D9E75" />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => setPostSheetOpen(true)}
                className="px-2"
              >
                <Pencil size={20} color="#1D9E75" />
              </TouchableOpacity>
            </View>
          ),
        }}
      />
      <View className="flex-1 bg-surface">
        <View className="bg-white px-4 pt-4 pb-3 border-b border-gray-100">
          <View className="flex-row items-center mb-3">
            <StatusBadge status={project.status} />
            {project.clients && (
              <TouchableOpacity
                onPress={() =>
                  router.push(`/(app)/clients/${project.client_id}`)
                }
                className="ml-2 px-2 py-0.5"
              >
                <Text className="text-xs text-gray-500">
                  for{" "}
                  <Text className="text-primary font-medium">
                    {project.clients.name}
                  </Text>
                </Text>
              </TouchableOpacity>
            )}
          </View>
          <View className="flex-row">
            {TABS.map((tab) => (
              <TouchableOpacity
                key={tab}
                onPress={() => setActiveTab(tab)}
                className="mr-5 pb-2"
                style={{
                  borderBottomWidth: 2,
                  borderBottomColor:
                    activeTab === tab ? "#1D9E75" : "transparent",
                }}
              >
                <Text
                  className={`text-sm font-medium ${
                    activeTab === tab ? "text-primary" : "text-gray-500"
                  }`}
                >
                  {tab}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {activeTab === "Updates" && <UpdateFeed projectId={project.id} />}
        {activeTab === "Tasks" && <TasksList projectId={project.id} />}
        {activeTab === "Files" && (
          <FilesList
            projectId={project.id}
            onUploadPress={() => setPostSheetOpen(true)}
          />
        )}
        {activeTab === "Time" && (
          <TimeTracker
            project={{
              id: project.id,
              user_id: project.user_id,
              hourly_rate: project.hourly_rate,
              currency: project.currency,
              billing_type: project.billing_type,
            }}
          />
        )}
        {activeTab === "Messages" && <MessagesThread projectId={project.id} />}
        {activeTab === "Info" && <InfoTab project={project} onReload={load} />}
      </View>
      <PostUpdateSheet
        projectId={project.id}
        visible={postSheetOpen}
        onClose={() => setPostSheetOpen(false)}
      />
    </>
  );
}

function InfoTab({
  project,
  onReload,
}: {
  project: Project;
  onReload: () => void;
}) {
  async function setStatus(next: string) {
    const { error } = await supabase
      .from("projects")
      .update({ status: next })
      .eq("id", project.id);
    if (error) {
      Alert.alert("Could not update", error.message);
      return;
    }
    onReload();
  }

  async function handleDelete() {
    const confirmed =
      typeof window !== "undefined" && typeof window.confirm === "function"
        ? window.confirm(`Delete "${project.title}"? This cannot be undone.`)
        : true;
    if (!confirmed) return;
    const { error } = await supabase
      .from("projects")
      .delete()
      .eq("id", project.id);
    if (error) {
      Alert.alert("Could not delete", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/projects");
  }

  async function handleSaveAsTemplate() {
    // Prompt for a name. Web: window.prompt. Native: defaults to project title.
    let name = project.title;
    if (typeof window !== "undefined" && typeof window.prompt === "function") {
      const r = window.prompt(
        "Save this project as a reusable template. Pick a name:",
        project.title,
      );
      if (r === null) return; // user cancelled
      name = (r ?? "").trim() || project.title;
    }

    // Snapshot the project's open tasks (titles only) as the template's default tasks.
    const { data: openTasks } = await supabase
      .from("tasks")
      .select("title")
      .eq("project_id", project.id)
      .eq("done", false)
      .order("sort_order", { ascending: true });

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert("Not signed in", "Please sign in again.");
      return;
    }

    const { error } = await supabase.from("project_templates").insert({
      user_id: user.id,
      name,
      description: project.description,
      default_budget: project.budget,
      default_currency: project.currency,
      default_billing_type: (project.billing_type as any) ?? "fixed",
      default_hourly_rate: project.hourly_rate,
      default_tasks: (openTasks ?? []).map((t) => ({ title: t.title })),
    });
    if (error) {
      Alert.alert("Could not save template", error.message);
      return;
    }
    if (typeof window !== "undefined" && typeof window.alert === "function") {
      window.alert(
        `Saved "${name}" as a template. You'll see it as an option when you create your next project.`,
      );
    } else {
      Alert.alert(
        "Template saved",
        `"${name}" is now an option on the new-project screen.`,
      );
    }
  }

  return (
    <ScrollView className="flex-1">
      {project.description && (
        <>
          <SectionTitle>Description</SectionTitle>
          <View className="mx-4 bg-white rounded-2xl px-4 py-3 mb-6">
            <Text className="text-sm text-gray-700">{project.description}</Text>
          </View>
        </>
      )}

      <SectionTitle>Details</SectionTitle>
      <View className="mx-4 bg-white rounded-2xl overflow-hidden mb-6">
        <Row
          icon={<User size={18} color="#1D9E75" />}
          label="Client"
          value={project.clients?.name ?? "—"}
        />
        <Divider />
        <Row
          icon={<Wallet size={18} color="#1D9E75" />}
          label="Budget"
          value={
            project.budget
              ? `${currencySymbol(project.currency)}${Number(project.budget).toFixed(2)}`
              : "—"
          }
        />
        <Divider />
        <Row
          icon={<Calendar size={18} color="#1D9E75" />}
          label="Start"
          value={project.start_date ?? "—"}
        />
        <Divider />
        <Row
          icon={<Calendar size={18} color="#1D9E75" />}
          label="End"
          value={project.end_date ?? "—"}
        />
        {project.clients?.email && (
          <>
            <Divider />
            <Row
              icon={<Mail size={18} color="#1D9E75" />}
              label="Client email"
              value={project.clients.email}
            />
          </>
        )}
      </View>

      <MilestoneTracker projectId={project.id} currency={project.currency} />

      <SectionTitle>Status</SectionTitle>
      <View className="mx-4 flex-row flex-wrap gap-2 mb-6">
        {["active", "paused", "completed", "archived"].map((s) => (
          <TouchableOpacity
            key={s}
            onPress={() => setStatus(s)}
            disabled={project.status === s}
            className={`px-3 py-2 rounded-full ${
              project.status === s
                ? "bg-primary"
                : "bg-white border border-gray-100"
            }`}
          >
            <Text
              className={`text-xs font-medium capitalize ${
                project.status === s ? "text-white" : "text-gray-700"
              }`}
            >
              {s}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity
        onPress={handleSaveAsTemplate}
        className="mx-4 mb-3 rounded-2xl bg-white border border-gray-200 py-4 flex-row items-center justify-center"
      >
        <Text className="text-base text-gray-900 font-medium">
          Save as template
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={handleDelete}
        className="mx-4 mb-12 rounded-2xl bg-white py-4 flex-row items-center justify-center"
      >
        <Trash2 size={18} color="#EF4444" />
        <Text className="ml-2 text-base text-red-500 font-medium">
          Delete project
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text className="px-4 mt-4 mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
      {children}
    </Text>
  );
}

function Row({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <View className="px-4 py-3 flex-row items-center">
      {icon}
      <View className="ml-3 flex-1">
        <Text className="text-xs text-gray-400">{label}</Text>
        <Text className="text-base text-gray-900 mt-0.5">{value}</Text>
      </View>
    </View>
  );
}

function Divider() {
  return <View className="h-px bg-gray-100 ml-12" />;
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
      <Text className="text-xs font-medium capitalize" style={{ color }}>
        {status}
      </Text>
    </View>
  );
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
