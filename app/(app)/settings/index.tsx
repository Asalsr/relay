import { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  Platform,
  I18nManager,
} from "react-native";
import { useTranslation } from "react-i18next";
import * as Updates from "expo-updates";
import { Check } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { setLanguage, SUPPORTED_LANGUAGES, type SupportedLanguage } from "../../../lib/i18n";
import { clearPushToken } from "../../../lib/push";

const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  en: "English",
  it: "Italiano",
  fa: "فارسی",
  sv: "Svenska",
};

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const [switching, setSwitching] = useState(false);

  async function handleSignOut() {
    // Clear before signOut so we still have an authed session for the update.
    await clearPushToken().catch(() => {});
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert(t("common.error"), error.message);
    }
  }

  async function pickLanguage(next: SupportedLanguage) {
    if (next === i18n.language || switching) return;
    setSwitching(true);
    await setLanguage(next);
    // Persist on the user profile so future logins remember it.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await supabase
        .from("users")
        .update({ language: next })
        .eq("id", user.id);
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
      } catch {
        // best-effort
      }
    }
    setSwitching(false);
  }

  return (
    <View className="flex-1 bg-surface px-4 pt-6">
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
              {i18n.language === lang && (
                <Check size={18} color="#1D9E75" />
              )}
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
    </View>
  );
}
