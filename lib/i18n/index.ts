import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import * as Localization from "expo-localization";
import AsyncStorage from "@react-native-async-storage/async-storage";

import en from "./en.json";
import it from "./it.json";
import fa from "./fa.json";
import sv from "./sv.json";

export const SUPPORTED_LANGUAGES = ["en", "it", "fa", "sv"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const STORAGE_KEY = "relay.language";

export function pickInitialLanguage(stored?: string | null): SupportedLanguage {
  if (stored && (SUPPORTED_LANGUAGES as readonly string[]).includes(stored)) {
    return stored as SupportedLanguage;
  }
  const device = Localization.getLocales?.()?.[0]?.languageCode;
  if (device && (SUPPORTED_LANGUAGES as readonly string[]).includes(device)) {
    return device as SupportedLanguage;
  }
  return "en";
}

let initialized = false;
export function initI18n(language: SupportedLanguage = "en") {
  if (initialized) {
    if (i18n.language !== language) {
      i18n.changeLanguage(language);
    }
    return i18n;
  }
  initialized = true;
  i18n.use(initReactI18next).init({
    compatibilityJSON: "v4",
    resources: {
      en: { translation: en },
      it: { translation: it },
      fa: { translation: fa },
      sv: { translation: sv },
    },
    lng: language,
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
  return i18n;
}

export async function loadStoredLanguage(): Promise<SupportedLanguage> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return pickInitialLanguage(stored);
  } catch {
    return pickInitialLanguage(null);
  }
}

export async function setLanguage(lang: SupportedLanguage) {
  await AsyncStorage.setItem(STORAGE_KEY, lang);
  await i18n.changeLanguage(lang);
}

export { i18n };
