import { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { supabase } from "../../lib/supabase";
import {
  Plus,
  Sparkles,
  CreditCard,
  FileSignature,
  Repeat,
  Receipt,
  BarChart3,
  ScrollText,
  FileText,
  ClipboardList,
} from "lucide-react-native";
import OnboardingChecklist, {
  EMPTY_ONBOARDING,
  type OnboardingState,
} from "../../components/OnboardingChecklist";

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
  pendingSummaries: number;
  stripeConnected: boolean;
  totalUpdates: number;
  onboarding: OnboardingState;
  userId: string | null;
}

export default function DashboardScreen() {
  const { t } = useTranslation();
  const [data, setData] = useState<DashboardData>({
    activeProjects: 0,
    totalClients: 0,
    unpaidAmount: 0,
    recentUpdates: [],
    pendingSummaries: 0,
    stripeConnected: false,
    totalUpdates: 0,
    onboarding: EMPTY_ONBOARDING,
    userId: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [userName, setUserName] = useState("");

  async function loadData() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const [
      projectsRes,
      clientsRes,
      invoicesRes,
      updatesRes,
      profileRes,
      pendingRes,
    ] = await Promise.all([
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
        // Exclude unapproved AI summary drafts — they already show in the
        // "ready for review" banner above; double-listing them is noise.
        .or("type.neq.ai_summary,is_client_visible.eq.true")
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("users")
        .select(
          "full_name, stripe_account_id, stripe_charges_enabled, onboarding_steps",
        )
        .eq("id", user.id)
        .single(),
      supabase
        .from("updates")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("type", "ai_summary")
        .eq("is_client_visible", false),
    ]);

    const unpaid = (invoicesRes.data || []).reduce(
      (sum, inv) => sum + Number(inv.total || 0),
      0,
    );
    setUserName(
      profileRes.data?.full_name || user.email?.split("@")[0] || "there",
    );

    const savedOnboarding = (profileRes.data?.onboarding_steps ?? {}) as Partial<OnboardingState>;
    setData({
      activeProjects: projectsRes.count || 0,
      totalClients: clientsRes.count || 0,
      unpaidAmount: unpaid,
      recentUpdates: (updatesRes.data as unknown as RecentUpdate[]) || [],
      pendingSummaries: pendingRes.count || 0,
      stripeConnected:
        !!profileRes.data?.stripe_account_id &&
        !!profileRes.data?.stripe_charges_enabled,
      totalUpdates: (updatesRes.data || []).length,
      onboarding: { ...EMPTY_ONBOARDING, ...savedOnboarding },
      userId: user.id,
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
          {t("dashboard.greeting", { name: userName })}
        </Text>
        <Text className="text-base text-gray-500 mb-6">
          {t("dashboard.overview")}
        </Text>

        {data.userId && (
          <OnboardingChecklist
            userId={data.userId}
            state={data.onboarding}
            hasAnyClient={data.totalClients > 0}
            hasAnyUpdate={data.totalUpdates > 0}
            onChanged={loadData}
          />
        )}

        {!data.stripeConnected && (
          <TouchableOpacity
            onPress={() => router.push("/(app)/settings")}
            className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 mb-3 flex-row items-center"
          >
            <CreditCard size={18} color="#B45309" />
            <Text className="ml-2 text-sm text-amber-900 flex-1">
              Connect Stripe to start accepting invoice payments.
            </Text>
            <Text className="text-sm text-amber-900 font-semibold">
              Set up →
            </Text>
          </TouchableOpacity>
        )}

        {data.pendingSummaries > 0 && (
          <TouchableOpacity
            onPress={() => router.push("/(app)/summaries")}
            className="bg-primary/10 border border-primary/30 rounded-2xl px-4 py-3 mb-6 flex-row items-center"
          >
            <Sparkles size={18} color="#1D9E75" />
            <Text className="ml-2 text-sm text-gray-800 flex-1">
              {t("dashboard.summariesReady", { count: data.pendingSummaries })}
            </Text>
            <Text className="text-sm text-primary font-medium">
              {t("dashboard.review")}
            </Text>
          </TouchableOpacity>
        )}

        <View className="flex-row gap-3 mb-6">
          <TouchableOpacity
            onPress={() => router.push("/(app)/projects")}
            className="flex-1 bg-white rounded-2xl p-4"
          >
            <Text className="text-3xl font-bold text-primary">
              {data.activeProjects}
            </Text>
            <Text className="text-sm text-gray-500 mt-1">{t("dashboard.activeProjects")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(app)/invoices")}
            className="flex-1 bg-white rounded-2xl p-4"
          >
            <Text className="text-3xl font-bold text-gray-900">
              €{data.unpaidAmount.toFixed(0)}
            </Text>
            <Text className="text-sm text-gray-500 mt-1">{t("dashboard.unpaidInvoices")}</Text>
          </TouchableOpacity>
        </View>

        <View className="flex-row gap-3 mb-3">
          <TouchableOpacity
            onPress={() => router.push("/(app)/clients/new")}
            className="flex-1 bg-primary rounded-xl py-3 flex-row items-center justify-center gap-2"
          >
            <Plus size={16} color="white" />
            <Text className="text-white font-semibold text-sm">{t("dashboard.newClient")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(app)/invoices/new")}
            className="flex-1 border border-primary rounded-xl py-3 flex-row items-center justify-center gap-2"
          >
            <Plus size={16} color="#1D9E75" />
            <Text className="text-primary font-semibold text-sm">
              {t("dashboard.newInvoice")}
            </Text>
          </TouchableOpacity>
        </View>
        <View className="flex-row flex-wrap gap-3 mb-8">
          <TouchableOpacity
            onPress={() => router.push("/(app)/estimates" as any)}
            className="bg-white rounded-xl py-3 flex-row items-center justify-center gap-2"
            style={{ flexGrow: 1, flexBasis: "47%" }}
          >
            <FileSignature size={16} color="#1D9E75" />
            <Text className="text-gray-700 font-medium text-sm">
              Estimates
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(app)/recurring" as any)}
            className="bg-white rounded-xl py-3 flex-row items-center justify-center gap-2"
            style={{ flexGrow: 1, flexBasis: "47%" }}
          >
            <Repeat size={16} color="#1D9E75" />
            <Text className="text-gray-700 font-medium text-sm">
              Recurring
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(app)/expenses" as any)}
            className="bg-white rounded-xl py-3 flex-row items-center justify-center gap-2"
            style={{ flexGrow: 1, flexBasis: "47%" }}
          >
            <Receipt size={16} color="#1D9E75" />
            <Text className="text-gray-700 font-medium text-sm">
              Expenses
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(app)/reports" as any)}
            className="bg-white rounded-xl py-3 flex-row items-center justify-center gap-2"
            style={{ flexGrow: 1, flexBasis: "47%" }}
          >
            <BarChart3 size={16} color="#1D9E75" />
            <Text className="text-gray-700 font-medium text-sm">
              Reports
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(app)/contracts" as any)}
            className="bg-white rounded-xl py-3 flex-row items-center justify-center gap-2"
            style={{ flexGrow: 1, flexBasis: "47%" }}
          >
            <ScrollText size={16} color="#1D9E75" />
            <Text className="text-gray-700 font-medium text-sm">
              Contracts
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(app)/proposals" as any)}
            className="bg-white rounded-xl py-3 flex-row items-center justify-center gap-2"
            style={{ flexGrow: 1, flexBasis: "47%" }}
          >
            <FileText size={16} color="#1D9E75" />
            <Text className="text-gray-700 font-medium text-sm">
              Proposals
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(app)/forms" as any)}
            className="bg-white rounded-xl py-3 flex-row items-center justify-center gap-2"
            style={{ flexGrow: 1, flexBasis: "47%" }}
          >
            <ClipboardList size={16} color="#1D9E75" />
            <Text className="text-gray-700 font-medium text-sm">
              Intake forms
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
              {"No activity yet.\nCreate a client to get started."}
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}
