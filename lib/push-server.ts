// Server-only helper for sending Expo push notifications and cleaning up
// stale tokens. Import only from API routes (+api.ts) — never from client code.

import { supabaseAdmin } from "./supabase-admin";

type ExpoPushMessage = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

type ExpoPushTicket = {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string; [k: string]: unknown };
};

// Errors Expo returns when a token is no longer valid. We null these out of the
// users table so we don't keep retrying — the next sign-in re-registers a fresh
// token via lib/push.ts.
const STALE_TOKEN_ERRORS = new Set([
  "DeviceNotRegistered",
  "InvalidCredentials",
]);

export async function sendExpoPush(message: ExpoPushMessage): Promise<void> {
  let res: Response;
  try {
    res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...message,
        sound: "default",
        priority: "high",
      }),
    });
  } catch (e) {
    console.warn("[push] network error", e);
    return;
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.warn(`[push] http ${res.status}`, text.slice(0, 200));
    return;
  }

  let payload: { data?: ExpoPushTicket | ExpoPushTicket[] };
  try {
    payload = await res.json();
  } catch {
    return;
  }

  const tickets: ExpoPushTicket[] = Array.isArray(payload.data)
    ? payload.data
    : payload.data
      ? [payload.data]
      : [];

  for (const ticket of tickets) {
    if (ticket.status !== "error") continue;
    const code = ticket.details?.error;
    if (typeof code === "string" && STALE_TOKEN_ERRORS.has(code)) {
      await clearStalePushToken(message.to);
    } else {
      console.warn("[push] expo error", code, ticket.message);
    }
  }
}

async function clearStalePushToken(token: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("users")
    .update({ expo_push_token: null })
    .eq("expo_push_token", token);
  if (error) {
    console.warn("[push] could not clear stale token", error.message);
  }
}
