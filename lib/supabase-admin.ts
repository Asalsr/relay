// Server-only Supabase client using the service role / secret key.
// IMPORTANT: never import this file from client-side code (screens, components).
// API routes (files ending in +api.ts) run only on the server, so importing
// from there is safe.

import { createClient } from "@supabase/supabase-js";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url) {
  throw new Error("EXPO_PUBLIC_SUPABASE_URL is not set");
}
if (!serviceKey) {
  throw new Error(
    "SUPABASE_SERVICE_ROLE_KEY is not set — API routes need it to bypass RLS",
  );
}

export const supabaseAdmin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
