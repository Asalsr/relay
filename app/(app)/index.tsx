import { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from "react-native";
import { supabase } from "../../lib/supabase";
import { Plus } from "lucide-react-native";

interface RecentUpdate {
  id: string;
  content: string;
  created_at: string;
  projects: { title: string } | null;
}

interface DashboardData {
  activeProjects: number;
  totalClients: number;
  unpaidAmount: number;
  recentUpdates: RecentUpdate[];
}

export default function DashboardScreen() {
  const [data, setData] = useState<DashboardData>({
    activeProjects: 0,
    totalClients: 0,
    unpaidAmount: 0,
    recentUpdates: [],
  });
  const [refreshing, setRefreshing] = useState(false);
  const [userName, setUserName] = useState("");

  async function loadData() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const [projectsRes, clientsRes, invoicesRes, updatesRes, profileRes] =
      await Promise.all([
        supabase
          .from("projects")
          .select("id", { count: "exact" })
          .eq("user_id", user.id)
          .eq("status", "active"),
        supabase
          .from("clients")
          .select("id", { count: "exact" })
          .eq("user_id", user.id),
        supabase
          .from("invoices")
          .select("total")
          .eq("user_id", user.id)
          .in("status", ["sent", "overdue"]),
        supabase
          .from("updates")
          .select("id, content, created_at, projects(title)")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(5),
        supabase.from("users").select("full_name").eq("id", user.id).single(),
      ]);

    const unpaid = (invoicesRes.data || []).reduce(
      (sum, inv) => sum + Number(inv.total || 0),
      0,
    );
    setUserName(
      profileRes.data?.full_name || user.email?.split("@")[0] || "there",
    );
    setData({
      activeProjects: projectsRes.count || 0,
      totalClients: clientsRes.count || 0,
      unpaidAmount: unpaid,
      recentUpdates: (updatesRes.data as unknown as RecentUpdate[]) || [],
    });
  }

  useEffect(() => {
    loadData();
  }, []);

  return (
    <ScrollView
      className="flex-1 bg-surface"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await loadData();
            setRefreshing(false);
          }}
          tintColor="#1D9E75"
        />
      }
    >
      <View className="px-4 pt-6 pb-8">
        <Text className="text-2xl font-semibold text-gray-900 mb-1">
          Hi, {userName}
        </Text>
        <Text className="text-base text-gray-500 mb-6">
          Here is your overview
        </Text>

        <View className="flex-row gap-3 mb-6">
          <View className="flex-1 bg-white rounded-2xl p-4">
            <Text className="text-3xl font-bold text-primary">
              {data.activeProjects}
            </Text>
            <Text className="text-sm text-gray-500 mt-1">Active projects</Text>
          </View>
          <View className="flex-1 bg-white rounded-2xl p-4">
            <Text className="text-3xl font-bold text-gray-900">
              €{data.unpaidAmount.toFixed(0)}
            </Text>
            <Text className="text-sm text-gray-500 mt-1">Unpaid invoices</Text>
          </View>
        </View>

        <View className="flex-row gap-3 mb-8">
          <TouchableOpacity
            onPress={() =>
              Alert.alert("Coming soon", "New client form lands in task 1.6.")
            }
            className="flex-1 bg-primary rounded-xl py-3 flex-row items-center justify-center gap-2"
          >
            <Plus size={16} color="white" />
            <Text className="text-white font-semibold text-sm">New client</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() =>
              Alert.alert(
                "Coming soon",
                "New invoice form lands in task 3.2.",
              )
            }
            className="flex-1 border border-primary rounded-xl py-3 flex-row items-center justify-center gap-2"
          >
            <Plus size={16} color="#1D9E75" />
            <Text className="text-primary font-semibold text-sm">
              New invoice
            </Text>
          </TouchableOpacity>
        </View>

        {data.recentUpdates.length > 0 ? (
          <View>
            <Text className="text-base font-semibold text-gray-900 mb-3">
              Recent updates
            </Text>
            <View className="bg-white rounded-2xl overflow-hidden">
              {data.recentUpdates.map((update, index) => (
                <View
                  key={update.id}
                  className={`px-4 py-3 ${
                    index < data.recentUpdates.length - 1
                      ? "border-b border-gray-100"
                      : ""
                  }`}
                >
                  <Text className="text-xs text-primary font-medium mb-1">
                    {update.projects?.title}
                  </Text>
                  <Text className="text-sm text-gray-700" numberOfLines={2}>
                    {update.content}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <View className="bg-white rounded-2xl p-6 items-center">
            <Text className="text-sm text-gray-400 text-center">
              No activity yet.{"\n"}Create a client to get started.
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}
