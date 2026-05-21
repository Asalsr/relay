// Resolve API paths to absolute URLs. On web, the browser handles relative
// URLs natively. On native (iOS/Android), fetch needs an absolute URL — the
// device can't reach "localhost" or resolve a leading slash to anything
// meaningful, which surfaces as "JSON Parse error: Unexpected character: N"
// because the response body is some unrelated text page.

import { Platform } from "react-native";
import Constants from "expo-constants";

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;

  if (Platform.OS === "web") {
    // Relative URLs resolve to window.location.origin, which is correct for
    // both dev (localhost:8081) and prod (your deployed domain).
    return normalized;
  }

  // Native: prefer the explicit prod URL if set, otherwise fall back to the
  // dev server discovered via Expo Constants.
  const explicit = process.env.EXPO_PUBLIC_APP_URL;
  if (explicit) {
    return `${explicit.replace(/\/$/, "")}${normalized}`;
  }

  const hostUri =
    Constants.expoConfig?.hostUri ??
    // Older Expo Go shapes
    (Constants as any).expoGoConfig?.debuggerHost ??
    (Constants as any).manifest2?.extra?.expoClient?.hostUri ??
    (Constants as any).manifest?.debuggerHost;
  if (hostUri && typeof hostUri === "string") {
    const host = hostUri.split(":")[0];
    return `http://${host}:8081${normalized}`;
  }

  throw new Error(
    "Cannot resolve API base URL — set EXPO_PUBLIC_APP_URL in .env or run Expo dev server.",
  );
}
