import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  Platform,
  I18nManager,
  ActivityIndicator,
  Linking,
  ScrollView,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams } from "expo-router";
import * as Updates from "expo-updates";
import { Check, CreditCard, ExternalLink, AlertCircle, User } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { setLanguage, SUPPORTED_LANGUAGES, type SupportedLanguage } from "../../../lib/i18n";
import { clearPushToken } from "../../../lib/push";
import { apiUrl } from "../../../lib/api";

const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  en: "English",
  it: "Italiano",
  fa: "فارسی",
  sv: "Svenska",
};

type StripeStatus = {
  connected: boolean;
  chargesEnabled?: boolean;
  payoutsEnabled?: boolean;
  detailsSubmitted?: boolean;
  requirementsDue?: number;
};

type Profile = {
  email: string;
  fullName: string;
  plan: string | null;
};

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const params = useLocalSearchParams<{ stripe?: string }>();
  const [switching, setSwitching] = useState(false);
  const [stripeLoading, setStripeLoading] = useState(true);
  const [stripeStatus, setStripeStatus] = useState<StripeStatus>({ connected: false });
  const [connecting, setConnecting] = useState(false);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [fullNameDraft, setFullNameDraft] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const loadProfile = useCallback(async () => {
    setProfileLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    const { data } = await supabase
      .from("users")
      .select("email, full_name, plan")
      .eq("id", user.id)
      .single();
    const p: Profile = {
      email: data?.email ?? user.email ?? "",
      fullName: data?.full_name ?? "",
      plan: data?.plan ?? "free",
    };
    setProfile(p);
    setFullNameDraft(p.fullName);
    setProfileLoading(false);
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  async function saveFullName() {
    if (!profile) return;
    const next = fullNameDraft.trim();
    if (next === profile.fullName) return;
    setSavingProfile(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSavingProfile(false);
      return;
    }
    const { error } = await supabase
      .from("users")
      .update({ full_name: next || null })
      .eq("id", user.id);
    setSavingProfile(false);
    if (error) {
      Alert.alert(t("common.error"), error.message);
      return;
    }
    setProfile({ ...profile, fullName: next });
  }

  const loadStripeStatus = useCallback(async () => {
    setStripeLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setStripeStatus({ connected: false });
      setStripeLoading(false);
      return;
    }
    try {
      const res = await fetch(
        apiUrl(
          `/api/stripe/account-status?userId=${encodeURIComponent(user.id)}`,
        ),
      );
      const body = await res.json();
      if (res.ok) {
        setStripeStatus(body);
      } else {
        setStripeStatus({ connected: false });
      }
    } catch {
      setStripeStatus({ connected: false });
    } finally {
      setStripeLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStripeStatus();
  }, [loadStripeStatus]);

  // After returning from Stripe's hosted onboarding, the URL will contain
  // ?stripe=connected. Trigger a fresh status check so the UI reflects reality.
  useEffect(() => {
    if (params.stripe === "connected" || params.stripe === "refresh") {
      loadStripeStatus();
    }
  }, [params.stripe, loadStripeStatus]);

  async function handleSignOut() {
    await clearPushToken().catch(() => {});
    const { error } = await supabase.auth.signOut();
    if (error) Alert.alert(t("common.error"), error.message);
  }

  async function pickLanguage(next: SupportedLanguage) {
    if (next === i18n.language || switching) return;
    setSwitching(true);
    await setLanguage(next);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await supabase.from("users").update({ language: next }).eq("id", user.id);
    }
    const wantRTL = next === "fa";
    if (wantRTL !== I18nManager.isRTL) {
      I18nManager.allowRTL(wantRTL);
      I18nManager.forceRTL(wantRTL);
      try {
        if (Platform.OS === "web" && typeof window !== "undefined") {
          window.location.reload();
        } else {
          await Updates.reloadAsync();
        }
      } catch {}
    }
    setSwitching(false);
  }

  async function handleConnectStripe() {
    setConnecting(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setConnecting(false);
      Alert.alert("Not signed in", "Please sign in again.");
      return;
    }
    try {
      const origin =
        Platform.OS === "web" && typeof window !== "undefined"
          ? window.location.origin
          : undefined;
      const resolved = apiUrl("/api/stripe/connect");
      const res = await fetch(resolved, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, returnUrl: origin }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.location.href = body.url;
      } else {
        Linking.openURL(body.url);
      }
    } catch (e: any) {
      crossAlert("Could not start onboarding", e?.message ?? "Unknown error");
      setConnecting(false);
    }
  }

  // RN Web's Alert.alert silently no-ops in some configurations, hiding errors.
  // window.alert is reliable on web; Alert.alert is reliable on native.
  function crossAlert(title: string, message: string) {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  }

  return (
    <ScrollView className="flex-1 bg-surface" contentContainerStyle={{ padding: 16, paddingTop: 24 }}>
      <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
        Profile
      </Text>
      <View className="bg-white rounded-2xl px-4 py-4 mb-6">
        {profileLoading || !profile ? (
          <ActivityIndicator color="#1D9E75" />
        ) : (
          <>
            <View className="flex-row items-center mb-4">
              <View className="w-12 h-12 rounded-full bg-primary items-center justify-center mr-3">
                <Text className="text-white text-lg font-semibold">
                  {(profile.fullName || profile.email || "?")
                    .charAt(0)
                    .toUpperCase()}
                </Text>
              </View>
              <View className="flex-1">
                <Text className="text-xs text-gray-400">Email</Text>
                <Text className="text-sm text-gray-900" numberOfLines={1}>
                  {profile.email}
                </Text>
              </View>
              {profile.plan && profile.plan !== "free" && (
                <View className="bg-primary/10 px-2 py-0.5 rounded-full">
                  <Text className="text-xs text-primary font-medium capitalize">
                    {profile.plan}
                  </Text>
                </View>
              )}
            </View>
            <Text className="text-xs text-gray-400 mb-1">Full name</Text>
            <View className="flex-row items-center">
              <TextInput
                className="flex-1 bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
                placeholder="Your name"
                value={fullNameDraft}
                onChangeText={setFullNameDraft}
                onBlur={saveFullName}
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={saveFullName}
              />
              {savingProfile && (
                <ActivityIndicator
                  color="#1D9E75"
                  style={{ marginLeft: 8 }}
                />
              )}
            </View>
          </>
        )}
      </View>

      <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
        Payments
      </Text>
      <View className="bg-white rounded-2xl px-4 py-4 mb-6">
        {stripeLoading ? (
          <ActivityIndicator color="#1D9E75" />
        ) : !stripeStatus.connected ? (
          <>
            <View className="flex-row items-center mb-2">
              <CreditCard size={18} color="#1D9E75" />
              <Text className="ml-2 text-base font-medium text-gray-900">
                Connect Stripe to accept payments
              </Text>
            </View>
            <Text className="text-sm text-gray-500 mb-3">
              Your clients pay directly into your bank account via Stripe.
              Relay never touches the money. Takes about 3 minutes.
            </Text>
            <TouchableOpacity
              onPress={handleConnectStripe}
              disabled={connecting}
              className={`rounded-xl py-3 items-center flex-row justify-center ${
                connecting ? "bg-primary/60" : "bg-primary"
              }`}
            >
              {connecting ? (
                <ActivityIndicator color="white" />
              ) : (
                <>
                  <ExternalLink size={16} color="white" />
                  <Text className="ml-2 text-white font-semibold text-sm">
                    Connect Stripe
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </>
        ) : stripeStatus.chargesEnabled ? (
          <>
            <View className="flex-row items-center mb-1">
              <Check size={18} color="#1D9E75" />
              <Text className="ml-2 text-base font-medium text-gray-900">
                Stripe connected
              </Text>
            </View>
            <Text className="text-sm text-gray-500 mb-3">
              You can send invoices and accept payments. Stripe deposits payouts
              to your bank every 2–7 days.
            </Text>
            <TouchableOpacity
              onPress={handleConnectStripe}
              disabled={connecting}
              className="rounded-xl border border-gray-200 py-2.5 items-center flex-row justify-center"
            >
              <Text className="text-sm text-gray-700">
                {connecting ? "Loading…" : "Manage on Stripe →"}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <View className="flex-row items-center mb-1">
              <AlertCircle size={18} color="#F59E0B" />
              <Text className="ml-2 text-base font-medium text-gray-900">
                Onboarding not finished
              </Text>
            </View>
            <Text className="text-sm text-gray-500 mb-3">
              Stripe still needs some information from you
              {stripeStatus.requirementsDue
                ? ` (${stripeStatus.requirementsDue} item${stripeStatus.requirementsDue === 1 ? "" : "s"})`
                : ""}
              . Resume onboarding to start accepting payments.
            </Text>
            <TouchableOpacity
              onPress={handleConnectStripe}
              disabled={connecting}
              className={`rounded-xl py-3 items-center flex-row justify-center ${
                connecting ? "bg-primary/60" : "bg-primary"
              }`}
            >
              <Text className="text-white font-semibold text-sm">
                {connecting ? "Loading…" : "Continue onboarding"}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
        {t("settings.language")}
      </Text>
      <View className="bg-white rounded-2xl overflow-hidden mb-6">
        {SUPPORTED_LANGUAGES.map((lang, i) => (
          <View key={lang}>
            <TouchableOpacity
              onPress={() => pickLanguage(lang)}
              className="px-4 py-3 flex-row items-center justify-between"
              disabled={switching}
            >
              <Text className="text-base text-gray-900">
                {LANGUAGE_LABELS[lang]}
              </Text>
              {i18n.language === lang && <Check size={18} color="#1D9E75" />}
            </TouchableOpacity>
            {i < SUPPORTED_LANGUAGES.length - 1 && (
              <View className="h-px bg-gray-100 ml-4" />
            )}
          </View>
        ))}
      </View>

      <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
        {t("settings.account")}
      </Text>
      <View className="bg-white rounded-2xl overflow-hidden mb-6">
        <TouchableOpacity
          onPress={handleSignOut}
          className="px-4 py-4 flex-row items-center justify-between"
        >
          <Text className="text-base text-red-500 font-medium">
            {t("auth.signOut")}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}
