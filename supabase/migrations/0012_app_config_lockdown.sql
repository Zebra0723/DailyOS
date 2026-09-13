-- ============================================================================
-- DailyOS — lock down app_config (security fix)
-- Run this in the Supabase SQL editor.
--
-- app_config was created with a blanket public-read policy
-- (`for select using (true)`). That table holds SENSITIVE rows:
--   • 'global'    → maintenanceAllowlist = admin/owner email addresses
--   • 'ai_config' → the assistant's systemPromptOverride + provider settings
-- With the public policy, anyone holding the app's NEXT_PUBLIC_SUPABASE_ANON_KEY
-- (which ships in the client bundle) could read all of it, logged out, via
-- `supabase.from('app_config').select('*')`.
--
-- Every legitimate reader in the codebase (middleware, the (app) layout, the
-- maintenance page, and the hub/pulse/brain admin tools) uses the service-role
-- client, which bypasses RLS. So there is no need for ANY select policy — with
-- RLS enabled and no policy, the anon/authenticated roles get nothing and the
-- service role still reads everything. Safe to run more than once.
-- ============================================================================

alter table public.app_config enable row level security;
drop policy if exists "app_config public read" on public.app_config;
