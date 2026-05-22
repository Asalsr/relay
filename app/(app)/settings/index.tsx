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
import * as ImagePicker from "expo-image-picker";
import { Image } from "react-native";
import {
  Check,
  CreditCard,
  ExternalLink,
  AlertCircle,
  User,
  Image as ImageIcon,
  Trash2,
  Upload,
  Download,
  ShieldAlert,
  Globe,
} from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { setLanguage, SUPPORTED_LANGUAGES, type SupportedLanguage } from "../../../lib/i18n";
import { clearPushToken } from "../../../lib/push";
import { apiUrl } from "../../../lib/api";
import { isValidPortalDomain } from "../../../lib/portal-url";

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

type Business = {
  name: string;
  address: string;
  taxId: string;
  logoUrl: string | null;
  logoPath: string | null;
  brandColor: string | null;
  customDomain: string | null;
};

const BRAND_COLOR_PRESETS = [
  null,
  "#1D9E75",
  "#3B82F6",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#1A1A1A",
];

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

  const [business, setBusiness] = useState<Business | null>(null);
  const [businessNameDraft, setBusinessNameDraft] = useState("");
  const [addressDraft, setAddressDraft] = useState("");
  const [taxIdDraft, setTaxIdDraft] = useState("");
  const [savingBusiness, setSavingBusiness] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [hasDemo, setHasDemo] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);

  const [stripeTaxEnabled, setStripeTaxEnabled] = useState(false);
  const [togglingStripeTax, setTogglingStripeTax] = useState(false);

  const [customDomainDraft, setCustomDomainDraft] = useState("");
  const [savingDomain, setSavingDomain] = useState(false);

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
      .select(
        "email, full_name, plan, business_name, business_address, business_tax_id, business_logo_url, business_logo_path, brand_color, portal_custom_domain, stripe_tax_enabled",
      )
      .eq("id", user.id)
      .single();
    const p: Profile = {
      email: data?.email ?? user.email ?? "",
      fullName: data?.full_name ?? "",
      plan: data?.plan ?? "free",
    };
    setProfile(p);
    setFullNameDraft(p.fullName);

    const b: Business = {
      name: data?.business_name ?? "",
      address: data?.business_address ?? "",
      taxId: data?.business_tax_id ?? "",
      logoUrl: data?.business_logo_url ?? null,
      logoPath: data?.business_logo_path ?? null,
      brandColor: data?.brand_color ?? null,
      customDomain: data?.portal_custom_domain ?? null,
    };
    setBusiness(b);
    setBusinessNameDraft(b.name);
    setAddressDraft(b.address);
    setTaxIdDraft(b.taxId);
    setCustomDomainDraft(b.customDomain ?? "");
    setStripeTaxEnabled(Boolean(data?.stripe_tax_enabled));

    // Look for demo data so we can show "Remove demo data" if present.
    const { count: demoCount } = await supabase
      .from("clients")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_demo", true);
    setHasDemo((demoCount ?? 0) > 0);

    setProfileLoading(false);
  }, []);

  async function toggleStripeTax(next: boolean) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    setTogglingStripeTax(true);
    const { error } = await supabase
      .from("users")
      .update({ stripe_tax_enabled: next })
      .eq("id", user.id);
    setTogglingStripeTax(false);
    if (error) {
      crossAlert(t("common.error"), error.message);
      return;
    }
    setStripeTaxEnabled(next);
    if (next) {
      crossAlert(
        "Stripe Tax is on",
        "New payment links will use Stripe Tax for VAT/sales tax calculation. Make sure you've enabled Tax in your Stripe Express dashboard too.",
      );
    }
  }

  async function handleClearDemo() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const confirmed =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.confirm(
            "Remove demo data? This deletes the demo client, project, invoices, and messages.",
          )
        : true;
    if (!confirmed) return;
    setClearingDemo(true);
    try {
      const res = await fetch(apiUrl("/api/demo/clear"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        crossAlert("Could not remove demo data", body?.error ?? "Unknown error");
        return;
      }
      setHasDemo(false);
    } catch (e: any) {
      crossAlert("Could not remove demo data", e?.message ?? "Network error");
    } finally {
      setClearingDemo(false);
    }
  }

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

  async function saveBusinessField(
    field: "business_name" | "business_address" | "business_tax_id",
    nextValue: string,
    currentValue: string,
  ) {
    if (!business) return;
    const next = nextValue.trim();
    if (next === currentValue) return;
    setSavingBusiness(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSavingBusiness(false);
      return;
    }
    const { error } = await supabase
      .from("users")
      .update({ [field]: next || null })
      .eq("id", user.id);
    setSavingBusiness(false);
    if (error) {
      Alert.alert(t("common.error"), error.message);
      return;
    }
    const nextBusiness = { ...business };
    if (field === "business_name") nextBusiness.name = next;
    if (field === "business_address") nextBusiness.address = next;
    if (field === "business_tax_id") nextBusiness.taxId = next;
    setBusiness(nextBusiness);
  }

  async function setBrandColor(next: string | null) {
    if (!business) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase
      .from("users")
      .update({ brand_color: next })
      .eq("id", user.id);
    if (error) {
      crossAlert(t("common.error"), error.message);
      return;
    }
    setBusiness({ ...business, brandColor: next });
  }

  async function saveCustomDomain() {
    if (!business) return;
    const raw = customDomainDraft.trim();
    const next = raw.length === 0
      ? null
      : raw.replace(/^https?:\/\//i, "").replace(/\/+$/, "").toLowerCase();
    if ((next ?? null) === (business.customDomain ?? null)) return;
    if (next && !isValidPortalDomain(next)) {
      crossAlert(
        "Invalid domain",
        "Enter a hostname like portal.yourstudio.com (no https://, no path).",
      );
      return;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    setSavingDomain(true);
    const { error } = await supabase
      .from("users")
      .update({ portal_custom_domain: next })
      .eq("id", user.id);
    setSavingDomain(false);
    if (error) {
      crossAlert(t("common.error"), error.message);
      return;
    }
    setBusiness({ ...business, customDomain: next });
    setCustomDomainDraft(next ?? "");
  }

  async function handlePickLogo() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      crossAlert("Permission needed", "Allow photo access to upload a logo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.9,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await uploadLogo(asset.uri, asset.mimeType ?? "image/png", asset.fileName ?? null);
  }

  async function uploadLogo(uri: string, mimeType: string, fileName: string | null) {
    setUploadingLogo(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");

      const ext =
        (fileName && fileName.includes(".") ? fileName.split(".").pop() : null) ||
        (mimeType.split("/")[1] ?? "png");
      const cleanExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const path = `${user.id}/branding/logo-${Date.now()}.${cleanExt}`;

      const response = await fetch(uri);
      const blob = await response.blob();
      const { error: uploadErr } = await supabase.storage
        .from("project-files")
        .upload(path, blob, {
          contentType: mimeType,
          upsert: true,
        });
      if (uploadErr) throw uploadErr;

      const { data: urlData } = supabase.storage
        .from("project-files")
        .getPublicUrl(path);

      // Best-effort: remove the previous logo so we don't leak storage.
      if (business?.logoPath && business.logoPath !== path) {
        supabase.storage
          .from("project-files")
          .remove([business.logoPath])
          .catch(() => {});
      }

      const { error: updateErr } = await supabase
        .from("users")
        .update({
          business_logo_url: urlData.publicUrl,
          business_logo_path: path,
        })
        .eq("id", user.id);
      if (updateErr) throw updateErr;

      setBusiness((b) =>
        b ? { ...b, logoUrl: urlData.publicUrl, logoPath: path } : b,
      );
    } catch (e: any) {
      crossAlert("Could not upload logo", e?.message ?? "Unknown error");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleRemoveLogo() {
    if (!business?.logoPath) return;
    const confirmed =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.confirm("Remove logo?")
        : true;
    if (!confirmed) return;
    const path = business.logoPath;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    setUploadingLogo(true);
    const { error: updateErr } = await supabase
      .from("users")
      .update({ business_logo_url: null, business_logo_path: null })
      .eq("id", user.id);
    if (!updateErr) {
      setBusiness((b) => (b ? { ...b, logoUrl: null, logoPath: null } : b));
      supabase.storage.from("project-files").remove([path]).catch(() => {});
    }
    setUploadingLogo(false);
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

  async function handleExportData(format: "html" | "json" = "html") {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      crossAlert("Not signed in", "Please sign in again.");
      return;
    }
    const url = apiUrl(
      `/api/account/export?userId=${encodeURIComponent(user.id)}&format=${format}`,
    );
    // On web, the HTML report should open in a new tab (so the user can
    // browse it, print, or save as PDF). JSON always downloads as an
    // attachment via the server's Content-Disposition.
    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (format === "html") {
        window.open(url, "_blank", "noopener");
      } else {
        // For JSON we still want a download — let the anchor's download
        // attribute kick in.
        const a = document.createElement("a");
        a.href = url;
        a.download = `relay-export-${new Date().toISOString().slice(0, 10)}.json`;
        a.target = "_blank";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      return;
    }
    Linking.openURL(url).catch(() =>
      crossAlert("Could not open export", "Please try again."),
    );
  }

  async function handleDeleteAccount() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    // Cross-platform confirmation. On web we ask the user to TYPE the word DELETE.
    let confirmed = false;
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const typed = window.prompt(
        "This permanently deletes your account, all your clients, projects, invoices, files, and messages. This cannot be undone.\n\nType DELETE to confirm.",
      );
      confirmed = typed === "DELETE";
    } else {
      confirmed = await new Promise<boolean>((resolve) => {
        Alert.alert(
          "Delete account?",
          "This permanently deletes your account, clients, projects, invoices, files, and messages. This cannot be undone.",
          [
            { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
            {
              text: "Delete",
              style: "destructive",
              onPress: () => resolve(true),
            },
          ],
        );
      });
    }
    if (!confirmed) return;

    try {
      const res = await fetch(apiUrl("/api/account/delete"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, confirm: "DELETE" }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        crossAlert("Could not delete account", body?.error ?? "Unknown error");
        return;
      }
      // Force a sign-out so the client state matches the deletion.
      await clearPushToken().catch(() => {});
      await supabase.auth.signOut();
    } catch (e: any) {
      crossAlert("Could not delete account", e?.message ?? "Network error");
    }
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
        Business
      </Text>
      <View className="bg-white rounded-2xl px-4 py-4 mb-6">
        {profileLoading || !business ? (
          <ActivityIndicator color="#1D9E75" />
        ) : (
          <>
            <Text className="text-xs text-gray-500 mb-3">
              Shown on invoices, proposals, and the client portal header.
            </Text>

            {/* Logo */}
            <Text className="text-xs text-gray-400 mb-1">Logo</Text>
            <View className="flex-row items-center mb-4">
              <View className="w-16 h-16 rounded-xl bg-surface border border-gray-100 items-center justify-center mr-3 overflow-hidden">
                {business.logoUrl ? (
                  <Image
                    source={{ uri: business.logoUrl }}
                    style={{ width: 64, height: 64 }}
                    resizeMode="contain"
                  />
                ) : (
                  <ImageIcon size={24} color="#9B9B97" />
                )}
              </View>
              <View className="flex-1 flex-row gap-2">
                <TouchableOpacity
                  onPress={handlePickLogo}
                  disabled={uploadingLogo}
                  className={`rounded-xl px-3 py-2 flex-row items-center justify-center ${
                    uploadingLogo ? "bg-primary/60" : "bg-primary"
                  }`}
                >
                  {uploadingLogo ? (
                    <ActivityIndicator color="white" />
                  ) : (
                    <>
                      <Upload size={14} color="white" />
                      <Text className="ml-1.5 text-sm text-white font-medium">
                        {business.logoUrl ? "Replace" : "Upload"}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
                {business.logoUrl && (
                  <TouchableOpacity
                    onPress={handleRemoveLogo}
                    disabled={uploadingLogo}
                    className="rounded-xl px-3 py-2 border border-gray-200 flex-row items-center justify-center"
                  >
                    <Trash2 size={14} color="#EF4444" />
                    <Text className="ml-1.5 text-sm text-red-500">Remove</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Business name */}
            <Text className="text-xs text-gray-400 mb-1">Business name</Text>
            <TextInput
              className="bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
              placeholder="Your business or personal name on invoices"
              value={businessNameDraft}
              onChangeText={setBusinessNameDraft}
              onBlur={() =>
                saveBusinessField("business_name", businessNameDraft, business.name)
              }
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() =>
                saveBusinessField("business_name", businessNameDraft, business.name)
              }
            />

            {/* Address */}
            <Text className="text-xs text-gray-400 mb-1">Address</Text>
            <TextInput
              className="bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100 mb-3"
              placeholder="Street, city, country"
              value={addressDraft}
              onChangeText={setAddressDraft}
              onBlur={() =>
                saveBusinessField(
                  "business_address",
                  addressDraft,
                  business.address,
                )
              }
              multiline
              numberOfLines={2}
              style={{ minHeight: 64, textAlignVertical: "top" }}
            />

            {/* Tax ID */}
            <Text className="text-xs text-gray-400 mb-1">Tax ID / VAT</Text>
            <View className="flex-row items-center">
              <TextInput
                className="flex-1 bg-surface rounded-xl px-4 py-3 text-base text-gray-900 border border-gray-100"
                placeholder="VAT / IVA / Org. nr"
                value={taxIdDraft}
                onChangeText={setTaxIdDraft}
                onBlur={() =>
                  saveBusinessField(
                    "business_tax_id",
                    taxIdDraft,
                    business.taxId,
                  )
                }
                autoCorrect={false}
                autoCapitalize="characters"
                returnKeyType="done"
              />
              {savingBusiness && (
                <ActivityIndicator color="#1D9E75" style={{ marginLeft: 8 }} />
              )}
            </View>

            {/* Brand color */}
            <View className="h-px bg-gray-100 my-4" />
            <Text className="text-xs text-gray-400 mb-1">
              Portal accent color
            </Text>
            <Text className="text-xs text-gray-500 mb-2">
              Overrides the client's avatar color on their portal header.
              Leave on Default to use the per-client color.
            </Text>
            <View className="flex-row flex-wrap gap-2 mt-1">
              {BRAND_COLOR_PRESETS.map((c, i) => {
                const selected = (business.brandColor ?? null) === c;
                return (
                  <TouchableOpacity
                    key={c ?? "default"}
                    onPress={() => setBrandColor(c)}
                    className={`w-10 h-10 rounded-lg items-center justify-center ${
                      selected ? "border-2 border-gray-900" : ""
                    }`}
                    style={{
                      backgroundColor: c ?? "#F7F6F2",
                    }}
                  >
                    {c === null && (
                      <Text className="text-xs text-gray-500">Auto</Text>
                    )}
                    {selected && c !== null && (
                      <Check size={16} color="white" />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Custom portal domain (Studio upgrade hook) */}
            <View className="h-px bg-gray-100 my-4" />
            <View className="flex-row items-center mb-1">
              <Globe size={14} color="#9B9B97" />
              <Text className="ml-1.5 text-xs text-gray-400">
                Custom portal domain
              </Text>
            </View>
            <Text className="text-xs text-gray-500 mb-2">
              Serve client portals from your own domain (e.g.
              portal.yourstudio.com) instead of relay.app. Leave empty to use
              the default.
            </Text>
            <View className="flex-row items-center">
              <TextInput
                className="flex-1 bg-gray-50 rounded-lg px-3 py-2 text-base text-gray-900"
                value={customDomainDraft}
                onChangeText={setCustomDomainDraft}
                onBlur={saveCustomDomain}
                placeholder="portal.yourstudio.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="done"
              />
              {savingDomain && (
                <ActivityIndicator color="#1D9E75" style={{ marginLeft: 8 }} />
              )}
            </View>
            {business.customDomain && (
              <View className="mt-2 bg-gray-50 rounded-lg p-3">
                <Text className="text-xs font-medium text-gray-700 mb-1">
                  DNS setup
                </Text>
                <Text className="text-xs text-gray-500">
                  Add a CNAME record at your DNS provider:
                </Text>
                <Text className="text-xs text-gray-900 mt-1 font-mono">
                  {business.customDomain}  →  cname.vercel-dns.com
                </Text>
                <Text className="text-xs text-gray-500 mt-2">
                  Then email hello@relay.app so we can finish provisioning on
                  our side. Until then, your portal links will use the
                  default domain.
                </Text>
              </View>
            )}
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

        {stripeStatus.connected && stripeStatus.chargesEnabled && (
          <>
            <View className="h-px bg-gray-100 my-3" />
            <View className="flex-row items-start">
              <View className="flex-1 mr-3">
                <Text className="text-sm font-medium text-gray-900">
                  Stripe Tax (automatic VAT)
                </Text>
                <Text className="text-xs text-gray-500 mt-1 leading-5">
                  Let Stripe calculate VAT / sales tax at checkout based on
                  your client's country. Skips the manual tax field on
                  invoices. Requires Tax to also be enabled in your Stripe
                  Express dashboard.
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => toggleStripeTax(!stripeTaxEnabled)}
                disabled={togglingStripeTax}
                className={`mt-1 w-12 h-7 rounded-full justify-center ${
                  stripeTaxEnabled ? "bg-primary" : "bg-gray-300"
                }`}
                accessibilityRole="switch"
                accessibilityState={{ checked: stripeTaxEnabled }}
              >
                <View
                  className="w-5 h-5 rounded-full bg-white"
                  style={{
                    marginLeft: stripeTaxEnabled ? 24 : 4,
                  }}
                />
              </TouchableOpacity>
            </View>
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
      <View className="bg-white rounded-2xl overflow-hidden mb-3">
        {hasDemo && (
          <>
            <TouchableOpacity
              onPress={handleClearDemo}
              disabled={clearingDemo}
              className="px-4 py-4 flex-row items-center"
            >
              <Trash2 size={18} color="#1A1A1A" />
              <View className="ml-3 flex-1">
                <Text className="text-base text-gray-900 font-medium">
                  Remove demo data
                </Text>
                <Text className="text-xs text-gray-500 mt-0.5">
                  Deletes the demo client and everything attached to it.
                </Text>
              </View>
              {clearingDemo && <ActivityIndicator color="#1D9E75" />}
            </TouchableOpacity>
            <View className="h-px bg-gray-100 ml-4" />
          </>
        )}
        <TouchableOpacity
          onPress={() => handleExportData("html")}
          className="px-4 py-4 flex-row items-center"
        >
          <Download size={18} color="#1A1A1A" />
          <View className="ml-3 flex-1">
            <Text className="text-base text-gray-900 font-medium">
              Export my data
            </Text>
            <Text className="text-xs text-gray-500 mt-0.5">
              Opens a printable report with all your clients, projects, and
              invoices. From there you can save as PDF.
            </Text>
            <TouchableOpacity
              onPress={() => handleExportData("json")}
              className="mt-1"
            >
              <Text className="text-xs text-primary">
                Or download raw JSON (for re-import) →
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
        <View className="h-px bg-gray-100 ml-4" />
        <TouchableOpacity
          onPress={handleSignOut}
          className="px-4 py-4 flex-row items-center justify-between"
        >
          <Text className="text-base text-red-500 font-medium">
            {t("auth.signOut")}
          </Text>
        </TouchableOpacity>
      </View>

      <View className="bg-white rounded-2xl overflow-hidden mb-12 border border-red-100">
        <TouchableOpacity
          onPress={handleDeleteAccount}
          className="px-4 py-4 flex-row items-center"
        >
          <ShieldAlert size={18} color="#EF4444" />
          <View className="ml-3 flex-1">
            <Text className="text-base text-red-500 font-medium">
              Delete account
            </Text>
            <Text className="text-xs text-gray-500 mt-0.5">
              Permanently remove all your data. Cannot be undone.
            </Text>
          </View>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}
