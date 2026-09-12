"use server";

import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  describeReward,
  rewardCodeExpired,
  type Reward,
} from "@/lib/referral-rewards";
import { applyGrant } from "@/lib/entitlement";

type RedeemResult =
  | { ok: true; reward: Reward; label: string }
  | { ok: false; reason: "invalid" | "used" | "expired" | "not-active" | "no-user" };

export type MyRewardCode = {
  code: string;
  label: string;
  used: boolean;
  expired: boolean;
};

/** The reward codes issued to the signed-in user, newest first. Lets people see
 *  and redeem their codes in-app without depending on email. */
export async function getMyRewardCodes(): Promise<MyRewardCode[]> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  try {
    const { data } = await supabase
      .from("reward_codes")
      .select("code,kind,percent,plan_tier,plan_days,used,created_at")
      .eq("recipient_id", user.id)
      .order("created_at", { ascending: false });
    const now = Date.now();
    return (data ?? []).map((r) => {
      const reward: Reward =
        r.kind === "plan"
          ? {
              kind: "plan",
              tier: r.plan_tier === "pro" ? "pro" : "plus",
              days: r.plan_days ?? 0,
            }
          : { kind: "discount", percent: r.percent ?? 10 };
      return {
        code: r.code,
        label: describeReward(reward),
        used: r.used,
        expired: rewardCodeExpired(r.created_at, now),
      };
    });
  } catch {
    return [];
  }
}

/** Unclaimed, non-expired codes for the Today heads-up. */
export async function getClaimableRewardCodes(): Promise<
  { code: string; label: string }[]
> {
  const all = await getMyRewardCodes();
  return all
    .filter((c) => !c.used && !c.expired)
    .map(({ code, label }) => ({ code, label }));
}

/**
 * Claim a single-use reward code. The claim is a single conditional UPDATE
 * (only matches while `used` is false), so a code can be redeemed exactly once
 * across all accounts — a second attempt, even a simultaneous one, finds no row
 * to update and is rejected. Runs via the service client so it can flip the
 * flag regardless of who owns the code.
 */
export async function redeemRewardCode(raw: string): Promise<RedeemResult> {
  const code = raw.trim().toUpperCase();
  if (!code) return { ok: false, reason: "invalid" };

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "no-user" };

  const admin = createServiceClient();
  try {
    const { data: existing } = await admin
      .from("reward_codes")
      .select("code,kind,percent,plan_tier,plan_days,used,created_at,recipient_id")
      .eq("code", code)
      .maybeSingle();

    if (!existing) return { ok: false, reason: "invalid" };
    // A code must belong to THIS account. recipient_id is only null when the
    // original recipient's account was deleted (on delete set null); such an
    // orphaned code must not be claimable by whoever happens to hold the string.
    if (!existing.recipient_id || existing.recipient_id !== user.id)
      return { ok: false, reason: "invalid" };
    if (existing.used) return { ok: false, reason: "used" };
    if (rewardCodeExpired(existing.created_at, Date.now()))
      return { ok: false, reason: "expired" };

    // Claim atomically and REQUIRE exactly one affected row: supabase-js returns
    // error=null for an UPDATE that matches zero rows, so without the .select()
    // row-count check a concurrent double-redeem would both "succeed". The row
    // is only claimed here if it was still unused.
    const { data: claimed, error } = await admin
      .from("reward_codes")
      .update({
        used: true,
        used_by: user.id,
        used_at: new Date().toISOString(),
        recipient_id: existing.recipient_id,
      })
      .eq("code", code)
      .eq("used", false)
      .select("code");

    if (error) return { ok: false, reason: "not-active" };
    if (!claimed || claimed.length === 0) return { ok: false, reason: "used" };

    const data = existing;

    const reward: Reward =
      data.kind === "plan"
        ? {
            kind: "plan",
            tier: data.plan_tier === "pro" ? "pro" : "plus",
            days: data.plan_days ?? 0,
          }
        : { kind: "discount", percent: data.percent ?? 10 };

    // A plan reward is entitlement — write it to the authoritative app_metadata
    // store server-side (not via the client), merged so it never lowers a
    // better existing grant. A discount reward is a Stripe code used at
    // checkout, so it grants no in-app tier.
    if (reward.kind === "plan") {
      const expiresAt = reward.days > 0 ? Date.now() + reward.days * 86_400_000 : null;
      await applyGrant(admin, user.id, reward.tier, expiresAt);
    }

    return { ok: true, reward, label: describeReward(reward) };
  } catch {
    return { ok: false, reason: "not-active" };
  }
}
