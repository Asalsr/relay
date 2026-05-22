import { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  Circle,
  Plus,
  Eye,
  Sparkles,
  X,
} from "lucide-react-native";
import { supabase } from "../lib/supabase";
import { apiUrl } from "../lib/api";
import { portalShareUrl } from "../lib/portal-url";
import { copyToClipboard } from "../lib/clipboard";

async function loadCustomDomain(userId: string): Promise<string | null> {
  const { data } = await supabase
    .from("users")
    .select("portal_custom_domain")
    .eq("id", userId)
    .maybeSingle();
  return data?.portal_custom_domain ?? null;
}

export type OnboardingState = {
  firstClient: boolean;
  firstUpdate: boolean;
  viewedPortal: boolean;
  dismissed: boolean;
};

export const EMPTY_ONBOARDING: OnboardingState = {
  firstClient: false,
  firstUpdate: false,
  viewedPortal: false,
  dismissed: false,
};

type Props = {
  userId: string;
  state: OnboardingState;
  hasAnyClient: boolean;
  hasAnyUpdate: boolean;
  onChanged: () => void;
};

export default function OnboardingChecklist({
  userId,
  state,
  hasAnyClient,
  hasAnyUpdate,
  onChanged,
}: Props) {
  const { t } = useTranslation();
  const [seeding, setSeeding] = useState(false);

  // Derive completion: trust the row counts over the saved flags.
  const firstClient = state.firstClient || hasAnyClient;
  const firstUpdate = state.firstUpdate || hasAnyUpdate;
  const viewedPortal = state.viewedPortal;
  const allDone = firstClient && firstUpdate && viewedPortal;

  // Hide entirely if the user dismissed it OR completed all steps.
  if (state.dismissed || allDone) return null;

  async function saveStep(field: keyof OnboardingState, value: boolean) {
    const next = { ...state, [field]: value };
    await supabase
      .from("users")
      .update({ onboarding_steps: next })
      .eq("id", userId);
    onChanged();
  }

  async function dismiss() {
    await saveStep("dismissed", true);
  }

  async function loadDemo() {
    setSeeding(true);
    try {
      const res = await fetch(apiUrl("/api/demo/seed"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        Alert.alert(
          "Could not load demo",
          body?.error ?? "Please try again.",
        );
        return;
      }
      // Mark the first two steps as done since demo data populates a client + updates.
      await supabase
        .from("users")
        .update({
          onboarding_steps: {
            ...state,
            firstClient: true,
            firstUpdate: true,
          },
        })
        .eq("id", userId);
      onChanged();
    } catch (e: any) {
      Alert.alert("Could not load demo", e?.message ?? "Network error");
    } finally {
      setSeeding(false);
    }
  }

  async function viewPortal() {
    // Find any non-demo OR demo client to preview the portal for.
    const { data: client } = await supabase
      .from("clients")
      .select("portal_token, name")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!client) {
      Alert.alert(
        t("onboarding.step1"),
        t("onboarding.addClientFirst"),
      );
      return;
    }
    const customDomain = await loadCustomDomain(userId);
    const url = portalShareUrl(client.portal_token, customDomain);

    // Also stamp the step as done so the checklist updates.
    await saveStep("viewedPortal", true);

    // Open in browser. On native, opens Safari/Chrome. On web, new tab.
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.open(url, "_blank", "noopener");
    } else {
      const Linking = (await import("react-native")).Linking;
      Linking.openURL(url).catch(() => {});
    }
  }

  async function copyPortalLink() {
    const { data: client } = await supabase
      .from("clients")
      .select("portal_token")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!client) {
      Alert.alert(t("onboarding.step1"), t("onboarding.noClientYet"));
      return;
    }
    const customDomain = await loadCustomDomain(userId);
    const url = portalShareUrl(client.portal_token, customDomain);
    const ok = await copyToClipboard(url);
    Alert.alert(ok ? t("onboarding.portalCopied") : "Portal link", url);
    await saveStep("viewedPortal", true);
  }

  return (
    <View className="bg-white rounded-2xl border border-primary/20 p-4 mb-6">
      <View className="flex-row items-center mb-3">
        <Sparkles size={16} color="#1D9E75" />
        <Text className="ml-2 text-sm font-semibold text-gray-900 flex-1">
          {t("onboarding.title")}
        </Text>
        <TouchableOpacity onPress={dismiss} className="p-1">
          <X size={16} color="#9B9B97" />
        </TouchableOpacity>
      </View>

      <Step
        done={firstClient}
        label={t("onboarding.step1")}
        sub={t("onboarding.step1Sub")}
        action={
          firstClient
            ? undefined
            : {
                label: t("onboarding.step1Cta"),
                onPress: () => router.push("/(app)/clients/new"),
              }
        }
      />
      <Step
        done={firstUpdate}
        label={t("onboarding.step2")}
        sub={t("onboarding.step2Sub")}
        action={
          firstUpdate || !firstClient
            ? undefined
            : {
                label: t("onboarding.step2Cta"),
                onPress: () => router.push("/(app)/projects"),
              }
        }
      />
      <Step
        done={viewedPortal}
        label={t("onboarding.step3")}
        sub={t("onboarding.step3Sub")}
        action={
          viewedPortal || !firstClient
            ? undefined
            : { label: t("onboarding.step3Cta"), onPress: viewPortal }
        }
      />

      {!firstClient && (
        <TouchableOpacity
          onPress={loadDemo}
          disabled={seeding}
          className={`mt-3 rounded-xl py-2.5 flex-row items-center justify-center border ${
            seeding ? "border-gray-200 bg-gray-50" : "border-gray-200 bg-white"
          }`}
        >
          {seeding ? (
            <ActivityIndicator size="small" color="#6B6B68" />
          ) : (
            <Text className="text-sm text-gray-700 font-medium">
              {t("onboarding.loadDemo")}
            </Text>
          )}
        </TouchableOpacity>
      )}

      {firstClient && !viewedPortal && (
        <TouchableOpacity
          onPress={copyPortalLink}
          className="mt-3 rounded-xl py-2.5 flex-row items-center justify-center border border-gray-200"
        >
          <Text className="text-sm text-gray-700 font-medium">
            {t("onboarding.copyPortalLink")}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function Step({
  done,
  label,
  sub,
  action,
}: {
  done: boolean;
  label: string;
  sub: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View className="flex-row items-start py-2">
      <View className="mt-0.5 mr-3">
        {done ? (
          <CheckCircle2 size={20} color="#1D9E75" />
        ) : (
          <Circle size={20} color="#D4D4D2" />
        )}
      </View>
      <View className="flex-1">
        <Text
          className={`text-sm font-medium ${done ? "text-gray-400 line-through" : "text-gray-900"}`}
        >
          {label}
        </Text>
        {!done && (
          <Text className="text-xs text-gray-500 mt-0.5">{sub}</Text>
        )}
      </View>
      {action && (
        <TouchableOpacity
          onPress={action.onPress}
          className="ml-2 px-3 py-1.5 rounded-lg bg-primary"
        >
          <Text className="text-xs text-white font-semibold">
            {action.label}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
