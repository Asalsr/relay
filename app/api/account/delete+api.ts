// POST /api/account/delete
// Body: { userId: string, confirm: 'DELETE' }
//
// Permanently deletes the user's account. Cascades:
//   1. Storage objects under {userId}/...
//   2. Stripe Connect Express account (best-effort — does not abort if Stripe fails)
//   3. auth.users row → triggers public.users + all FK-cascaded rows
//
// In a production-grade system, this should require a fresh authentication
// (re-prompt password / re-send OTP). For v1, we accept the userId from the
// authenticated Supabase session on the caller side. Both should match.

import Stripe from "stripe";
import { supabaseAdmin } from "../../../lib/supabase-admin";

const STORAGE_BUCKET = "project-files";

export async function POST(request: Request): Promise<Response> {
  let body: { userId?: string; confirm?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { userId, confirm } = body;
  if (!userId) {
    return Response.json({ error: "userId required" }, { status: 400 });
  }
  if (confirm !== "DELETE") {
    return Response.json(
      { error: "Confirmation phrase missing or wrong" },
      { status: 400 },
    );
  }

  // 1. Stripe Connect cleanup (best-effort).
  try {
    const { data: profile } = await supabaseAdmin
      .from("users")
      .select("stripe_account_id")
      .eq("id", userId)
      .single();
    if (profile?.stripe_account_id && process.env.STRIPE_SECRET_KEY) {
      const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
      try {
        await stripe.accounts.del(profile.stripe_account_id);
      } catch (e) {
        console.warn(
          "[account/delete] could not delete Stripe Connect account",
          e,
        );
      }
    }
  } catch (e) {
    console.warn("[account/delete] stripe lookup failed", e);
  }

  // 2. Storage cleanup. Recursively list everything under {userId}/ and remove.
  try {
    await deleteStorageTree(STORAGE_BUCKET, userId);
  } catch (e) {
    console.warn("[account/delete] storage cleanup failed", e);
  }

  // 3. Delete the auth user. This cascades into public.users via FK,
  //    which cascades into every other table via ON DELETE CASCADE.
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error) {
    return Response.json(
      { error: `Could not delete auth user: ${error.message}` },
      { status: 500 },
    );
  }

  return Response.json({ ok: true });
}

async function deleteStorageTree(
  bucket: string,
  prefix: string,
): Promise<void> {
  // Supabase list() is one-level. Walk recursively.
  const { data: entries, error } = await supabaseAdmin.storage
    .from(bucket)
    .list(prefix, { limit: 1000 });
  if (error || !entries) return;

  const filePaths: string[] = [];
  const subPrefixes: string[] = [];
  for (const e of entries) {
    const full = `${prefix}/${e.name}`;
    // Supabase returns folder-like entries with id=null and metadata=null.
    if ((e as any).id == null && (e as any).metadata == null) {
      subPrefixes.push(full);
    } else {
      filePaths.push(full);
    }
  }
  if (filePaths.length > 0) {
    await supabaseAdmin.storage.from(bucket).remove(filePaths);
  }
  for (const sub of subPrefixes) {
    await deleteStorageTree(bucket, sub);
  }
}
