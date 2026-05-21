import Stripe from "stripe";
import { supabaseAdmin } from "../../../lib/supabase-admin";

const stripeSecret = process.env.STRIPE_SECRET_KEY;

/**
 * Start (or resume) Stripe Connect Express onboarding for a freelancer.
 *
 * Body: { userId, returnUrl? }
 * - userId: the auth.uid of the freelancer to onboard.
 * - returnUrl: where Stripe redirects after onboarding (or on the cancel
 *   "refresh" path). Defaults to the request origin + /settings.
 *
 * Returns: { url } — open this in the browser/webview to complete onboarding.
 *
 * What it does:
 * 1. If the user already has a `stripe_account_id`, reuse it. Otherwise create
 *    a new Express account and persist the id.
 * 2. Mint a one-time Account Link URL for either onboarding (account never
 *    completed) or update (came back to fix something).
 */
export async function POST(request: Request) {
  if (!stripeSecret) {
    return Response.json(
      { error: "STRIPE_SECRET_KEY is not configured" },
      { status: 500 },
    );
  }

  let body: { userId?: string; returnUrl?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { userId, returnUrl } = body;
  if (!userId) {
    return Response.json({ error: "userId is required" }, { status: 400 });
  }

  const origin =
    returnUrl ??
    request.headers.get("origin") ??
    process.env.EXPO_PUBLIC_APP_URL ??
    "http://localhost:8081";

  const { data: user, error: userErr } = await supabaseAdmin
    .from("users")
    .select("id, email, stripe_account_id")
    .eq("id", userId)
    .single();
  if (userErr || !user) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  const stripe = new Stripe(stripeSecret);

  let accountId = user.stripe_account_id;
  try {
    if (!accountId) {
      const account = await stripe.accounts.create({
        type: "express",
        email: user.email ?? undefined,
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
      });
      accountId = account.id;
      const { error: updateErr } = await supabaseAdmin
        .from("users")
        .update({ stripe_account_id: accountId })
        .eq("id", user.id);
      if (updateErr) throw new Error(updateErr.message);
    }

    const link = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${origin}/settings?stripe=refresh`,
      return_url: `${origin}/settings?stripe=connected`,
      type: "account_onboarding",
    });

    return Response.json({ url: link.url, accountId });
  } catch (e: any) {
    return Response.json(
      { error: e?.message ?? "Stripe error" },
      { status: 500 },
    );
  }
}
