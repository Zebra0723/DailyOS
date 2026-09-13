-- ============================================================================
-- DailyOS — one reward code per (recipient, milestone)
-- Run this in the Supabase SQL editor to make referral reward issuing
-- idempotent under Stripe's at-least-once webhook delivery.
--
-- Background: rewards are issued by convertReferralForUser(), which is called
-- from the Stripe webhook. Stripe can deliver the same event more than once
-- (retries; and both checkout.session.completed and subscription.created may
-- fire for one purchase), so the function can run concurrently for the same
-- conversion. The code now claims the conversion with an atomic conditional
-- UPDATE, but the reward-code inserts themselves were still check-then-act.
-- This unique index is the database-level backstop: even if two runs race past
-- the guard, only ONE code can ever exist per (recipient_id, milestone). The
-- duplicate insert fails and is swallowed (issueRewardCode returns null), so no
-- second code is minted and no second email is sent.
--
-- milestone 0 is the referred friend's welcome code; 1/5/7/10/25 are the
-- referrer's ladder rungs. Safe to run more than once.
-- ============================================================================

-- Clear out any pre-existing UNUSED duplicates first (keep the oldest per
-- bucket), so the unique index can be created. Used codes are never deleted;
-- if a bucket somehow holds two *used* codes the index creation will error and
-- should be investigated by hand.
delete from public.reward_codes rc
using public.reward_codes keep
where rc.recipient_id is not null
  and rc.milestone is not null
  and rc.used = false
  and keep.recipient_id = rc.recipient_id
  and keep.milestone = rc.milestone
  and keep.code <> rc.code
  and (
    keep.created_at < rc.created_at
    or (keep.created_at = rc.created_at and keep.code < rc.code)
  );

create unique index if not exists reward_codes_recipient_milestone_uidx
  on public.reward_codes (recipient_id, milestone)
  where recipient_id is not null and milestone is not null;
