import Stripe from "stripe";
import { supabaseAdmin } from "../../../lib/supabase-admin";

const stripeSecret = process.env.STRIPE_SECRET_KEY;

/**
 * GET /api/stripe/account-status?userId=...
 *
 * Looks up the user's connected Stripe account, asks Stripe for the current
 * onboarding state, mirrors `charges_enabled` into `users.stripe_charges_enabled`,
 * and returns a small JSON the Settings screen renders.
 */
export async function GET(request: Request) {
  if (!stripeSecret) {
    return Response.json(
      { error: "STRIPE_SECRET_KEY is not configured" },
      { status: 500 },
    );
  }
  const url = new URL(request.url);
  const userId = url.searchParams.get("userId");
  if (!userId) {
    return Response.json({ error: "Missing userId" }, { status: 400 });
  }

  const { data: user, error: userErr } = await supabaseAdmin
    .from("users")
    .select("id, stripe_account_id")
    .eq("id", userId)
    .single();
  if (userErr || !user) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }
  if (!user.stripe_account_id) {
    return Response.json({ connected: false });
  }

  try {
    const stripe = new Stripe(stripeSecret);
    const acct = await stripe.accounts.retrieve(user.stripe_account_id);

    const chargesEnabled = !!acct.charges_enabled;
    // Mirror the flag for fast reads from RLS-protected client code.
    await supabaseAdmin
      .from("users")
      .update({ stripe_charges_enabled: chargesEnabled })
      .eq("id", user.id);

    return Response.json({
      connected: true,
      accountId: user.stripe_account_id,
      chargesEnabled,
      payoutsEnabled: !!acct.payouts_enabled,
      detailsSubmitted: !!acct.details_submitted,
      requirementsDue:
        (acct.requirements?.currently_due ?? []).length +
        (acct.requirements?.past_due ?? []).length,
    });
  } catch (e: any) {
    return Response.json(
      { error: e?.message ?? "Stripe error" },
      { status: 500 },
    );
  }
}
