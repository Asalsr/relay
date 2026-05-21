// Push-notification helpers. expo-notifications is native-only and crashes
// when imported in an SSR / Node context, so everything here loads
// expo-notifications lazily, only after a Platform.OS check.

import { Platform } from "react-native";
import { supabase } from "./supabase";

export type RegisterResult =
  | { ok: true; token: string }
  | { ok: false; reason: string };

/**
 * Ask for permission, get an Expo push token, persist it on the current user's
 * `users.expo_push_token`. Safe to call on every sign-in — it's idempotent.
 */
export async function registerForPushNotifications(): Promise<RegisterResult> {
  if (Platform.OS === "web") {
    return { ok: false, reason: "web platform does not support expo push" };
  }

  const Notifications = await import("expo-notifications");
  const Device = await import("expo-device");
  const Constants = (await import("expo-constants")).default;

  if (!Device.isDevice) {
    return { ok: false, reason: "push only works on physical devices" };
  }

  // Foreground display behavior — banner + sound, no badge. Idempotent.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== "granted") {
    const req = await Notifications.requestPermissionsAsync();
    status = req.status;
  }
  if (status !== "granted") {
    return { ok: false, reason: "permission denied" };
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: "default",
    });
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId;

  let tokenResp;
  try {
    tokenResp = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
  } catch (e: any) {
    return { ok: false, reason: e?.message ?? "getExpoPushTokenAsync failed" };
  }
  const token = tokenResp.data;
  if (!token) {
    return { ok: false, reason: "empty token" };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, reason: "no signed-in user" };
  }

  const { error } = await supabase
    .from("users")
    .update({ expo_push_token: token })
    .eq("id", user.id);
  if (error) {
    return { ok: false, reason: `db update failed: ${error.message}` };
  }
  return { ok: true, token };
}

/**
 * Clear the saved push token. Call on sign-out so a shared device doesn't
 * keep pushing messages to a logged-out user. Safe to call on web — the
 * users-table column just gets nulled.
 */
export async function clearPushToken() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await supabase
    .from("users")
    .update({ expo_push_token: null })
    .eq("id", user.id);
}
