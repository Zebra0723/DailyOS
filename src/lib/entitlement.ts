import "server-only";
import type { createServiceClient } from "@/lib/supabase/server";
import { mergeGrant } from "@/lib/plan-merge";

// ----------------------------------------------------------------------------
// Authoritative entitlement.
//
// Paid access used to live in user_metadata, which a signed-in user can write
// themselves (supabase.auth.updateUser({data})) — so anyone could self-grant
// Pro and server gates trusted it. Entitlement now lives in app_metadata, which
// ONLY the service role can write (the same field isAdminUser already trusts).
//
// Two independent slots so a Stripe change can't wipe a reward grant and a
// reward can't be mistaken for a paid subscription:
//   app_metadata.sub_tier            "plus" | "pro" | null   (Stripe subscription)
//   app_metadata.grant_tier          "plus" | "pro" | null   (reward / promo)
//   app_metadata.grant_exp           number (ms) | null      (grant expiry)
//   app_metadata.stripe_customer     string                  (server-held)
//
// Effective tier = the higher of the active subscription and the active
// (non-expired) grant. Server gates read effectiveTierFromApp(); the client
// keeps reading user_metadata, which the writers below mirror the effective
// tier into purely for display — tampering with it no longer grants access.
// ----------------------------------------------------------------------------

export type Tier = "free" | "plus" | "pro";
const rank: Record<Tier, number> = { free: 0, plus: 1, pro: 2 };

type Admin = ReturnType<typeof createServiceClient>;
type AppMeta = Record<string, unknown> | undefined | null;

function asTier(v: unknown): Tier {
  return v === "plus" || v === "pro" ? v : "free";
}

/** The subscription tier (no expiry — Stripe manages its lifecycle). */
function subTier(am: AppMeta): Tier {
  return asTier(am?.sub_tier);
}

/** The reward/promo grant tier, or "free" once it has expired. */
function grantTier(am: AppMeta): Tier {
  const t = asTier(am?.grant_tier);
  if (t === "free") return "free";
  const exp = am?.grant_exp == null ? null : Number(am.grant_exp);
  if (exp && Date.now() > exp) return "free";
  return t;
}

/** The effective tier: the higher of the active subscription and active grant. */
export function effectiveTierFromApp(am: AppMeta): Tier {
  const s = subTier(am);
  const g = grantTier(am);
  return rank[s] >= rank[g] ? s : g;
}

/** The user_metadata mirror (display only) for a given app_metadata state. */
function mirrorFor(am: AppMeta): { plan: Tier; pro: boolean; plan_exp: number | null } {
  const eff = effectiveTierFromApp(am);
  // Show an expiry only when the effective tier is coming from a time-limited
  // grant (a subscription is lifetime-style until Stripe cancels it).
  const g = grantTier(am);
  const displayExp =
    eff !== "free" && g === eff && rank[g] >= rank[subTier(am)]
      ? (am?.grant_exp == null ? null : Number(am.grant_exp))
      : null;
  return { plan: eff, pro: eff === "pro", plan_exp: displayExp };
}

async function loadMeta(admin: Admin, userId: string) {
  const { data } = await admin.auth.admin.getUserById(userId);
  return {
    app: (data?.user?.app_metadata ?? {}) as Record<string, unknown>,
    user: (data?.user?.user_metadata ?? {}) as Record<string, unknown>,
  };
}

async function commit(
  admin: Admin,
  userId: string,
  existingUser: Record<string, unknown>,
  nextApp: Record<string, unknown>,
) {
  const mirror = mirrorFor(nextApp);
  await admin.auth.admin.updateUserById(userId, {
    app_metadata: nextApp,
    user_metadata: { ...existingUser, ...mirror },
  });
}

/** Set (or clear) the Stripe subscription tier. Preserves any reward grant. */
export async function setSubscriptionTier(
  admin: Admin,
  userId: string,
  tier: "plus" | "pro" | null,
  stripeCustomer?: string,
): Promise<void> {
  const { app, user } = await loadMeta(admin, userId);
  const nextApp = {
    ...app,
    sub_tier: tier ?? null,
    ...(stripeCustomer ? { stripe_customer: stripeCustomer } : {}),
  };
  await commit(admin, userId, user, nextApp);
}

/** Apply a reward/promo grant, never lowering an existing still-valid grant.
 *  Preserves any Stripe subscription. */
export async function applyGrant(
  admin: Admin,
  userId: string,
  tier: "plus" | "pro",
  expiresAt: number | null,
): Promise<void> {
  const { app, user } = await loadMeta(admin, userId);
  const curTier = grantTier(app);
  const curExp = app?.grant_exp == null ? null : Number(app.grant_exp);
  const merged = mergeGrant(
    { tier: curTier, exp: curTier === "free" ? null : curExp },
    { tier, exp: expiresAt },
  );
  const nextApp = {
    ...app,
    grant_tier: merged.tier === "free" ? null : merged.tier,
    grant_exp: merged.tier === "free" ? null : (merged.exp ?? null),
  };
  await commit(admin, userId, user, nextApp);
}

/** Clear the reward/promo grant (a "reset to free" code). Leaves any real Stripe
 *  subscription intact, and optionally toggles admin. */
export async function clearGrant(
  admin: Admin,
  userId: string,
  opts?: { revokeAdmin?: boolean },
): Promise<void> {
  const { app, user } = await loadMeta(admin, userId);
  const nextApp: Record<string, unknown> = {
    ...app,
    grant_tier: null,
    grant_exp: null,
  };
  if (opts?.revokeAdmin) nextApp.admin = false;
  await commit(admin, userId, user, nextApp);
}

/** Grant or revoke admin (service-role only), independent of plan. */
export async function setAdmin(
  admin: Admin,
  userId: string,
  isAdmin: boolean,
): Promise<void> {
  const { app, user } = await loadMeta(admin, userId);
  await commit(admin, userId, user, { ...app, admin: isAdmin });
}
