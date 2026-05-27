import "../global.css";
import { useEffect, useState } from "react";
import { Slot, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View, ActivityIndicator, Text, I18nManager } from "react-native";
import * as Updates from "expo-updates";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { initI18n, loadStoredLanguage } from "../lib/i18n";

// Routes a client opens without an account, which must bypass the auth gate:
// the read-only portal, public intake forms, and the contract signing page
// (app/contracts/sign/[token]). Keep this as the single source of truth — the
// gate checks it in two places, and a missing entry silently redirects clients
// to the login screen.
function isPublicRoute(segments: string[]): boolean {
  return (
    segments[0] === "portal" ||
    segments[0] === "form" ||
    (segments[0] === "contracts" && segments[1] === "sign")
  );
}

export default function RootLayout() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [bootError, setBootError] = useState<string | null>(null);
  const [i18nReady, setI18nReady] = useState(false);
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    loadStoredLanguage()
      .then(async (lang) => {
        if (cancelled) return;
        initI18n(lang);
        // RTL flip for Persian: requires a JS reload to take effect.
        if (typeof window === "undefined") return;
        const wantRTL = lang === "fa";
        if (wantRTL !== I18nManager.isRTL) {
          I18nManager.allowRTL(wantRTL);
          I18nManager.forceRTL(wantRTL);
          try {
            await Updates.reloadAsync();
          } catch {
            // Updates.reloadAsync isn't available on web — the page-reload
            // step there happens via setLanguage() in the picker. Safe to ignore.
          }
        }
        setI18nReady(true);
      })
      .catch(() => {
        initI18n("en");
        setI18nReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!cancelled) setSession(data.session);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("[RootLayout] getSession failed:", err);
        setBootError(err?.message ?? "Auth init failed");
        setSession(null);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  // Register for push notifications once we have a session. Fire-and-forget;
  // the helper itself handles platform/permission edge cases and silently
  // no-ops on web or denied permissions.
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    import("../lib/push").then(({ registerForPushNotifications }) => {
      if (cancelled) return;
      registerForPushNotifications().catch(() => {
        // The helper already swallows errors and returns {ok:false}; if the
        // import itself fails on a platform without expo-notifications, just
        // ignore — push is best-effort.
      });
    });
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (session === undefined) return;
    const inAuthGroup = segments[0] === "(auth)";
    if (isPublicRoute(segments)) return;
    if (!session && !inAuthGroup) {
      router.replace("/(auth)/login");
    } else if (session && inAuthGroup) {
      router.replace("/(app)");
    }
  }, [session, segments]);

  const inPublicGroup = isPublicRoute(segments);
  if (!i18nReady && !inPublicGroup) {
    return null;
  }
  if (session === undefined && !inPublicGroup) {
    return (
      <View
        style={{
          flex: 1,
          minHeight: "100%",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#FFFFFF",
        }}
      >
        <ActivityIndicator color="#1D9E75" size="large" />
        <Text style={{ marginTop: 16, color: "#6B6B68", fontSize: 14 }}>
          Loading Relay…
        </Text>
      </View>
    );
  }

  if (bootError) {
    return (
      <View
        style={{
          flex: 1,
          minHeight: "100%",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#FFFFFF",
          padding: 24,
        }}
      >
        <Text style={{ color: "#E24B4A", fontSize: 14, textAlign: "center" }}>
          Auth init error: {bootError}
        </Text>
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Slot />
    </>
  );
}
