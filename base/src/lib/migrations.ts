// The DailyOS setup migrations, bundled so Base can apply them in one tap.
// Every statement is idempotent (`if not exists`), so re-running is safe.
// Schemas here match exactly what the app + admin code expect.

export interface Migration {
  key: string;
  label: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    key: "app_config",
    label: "app_config (service-role only: announcement, maintenance, AI config)",
    sql: `create table if not exists public.app_config (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
-- app_config holds SENSITIVE rows: 'global' carries the maintenance allowlist
-- (admin/owner email addresses) and 'ai_config' carries the assistant's
-- system-prompt override + provider settings. It must NEVER be readable with
-- the public anon key that ships in the client bundle. Every legitimate reader
-- (middleware, the (app) layout, the maintenance page, hub/pulse/brain admin
-- tools) uses the service-role client, which bypasses RLS — so NO select policy
-- is granted here. This DROP removes the old blanket "using (true)" policy from
-- any environment that ran an earlier version of this migration.
drop policy if exists "app_config public read" on public.app_config;`,
  },
  {
    key: "admin_audit",
    label: "admin_audit (admin action log)",
    sql: `create table if not exists public.admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor text,
  action text,
  detail text,
  created_at timestamptz not null default now()
);
alter table public.admin_audit enable row level security;`,
  },
  {
    key: "admin_reminders",
    label: "admin_reminders (your admin to-dos)",
    sql: `create table if not exists public.admin_reminders (
  id uuid primary key default gen_random_uuid(),
  text text not null,
  done boolean not null default false,
  created_by text,
  created_at timestamptz not null default now()
);
alter table public.admin_reminders enable row level security;`,
  },
  {
    key: "scheduled_pushes",
    label: "scheduled_pushes (scheduled broadcast notifications)",
    sql: `create table if not exists public.scheduled_pushes (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'DailyOS',
  body text not null default '',
  url text not null default '/today',
  audience text not null default '',
  send_at timestamptz not null,
  sent boolean not null default false,
  created_by text,
  created_at timestamptz not null default now()
);
alter table public.scheduled_pushes add column if not exists audience text not null default '';
alter table public.scheduled_pushes enable row level security;
create index if not exists scheduled_pushes_due_idx on public.scheduled_pushes (sent, send_at);`,
  },
  {
    key: "inbox_handled",
    label: "inbox_items.handled column",
    sql: `alter table public.inbox_items add column if not exists handled boolean not null default false;`,
  },
  {
    key: "user_state",
    label: "user_state (cross-device sync: timezone, prefs, avatar)",
    sql: `create table if not exists public.user_state (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.user_state enable row level security;
drop policy if exists "user_state own rows" on public.user_state;
create policy "user_state own rows" on public.user_state
  using (auth.uid() = user_id) with check (auth.uid() = user_id);`,
  },
  {
    key: "push_log",
    label: "push_log (dedup ledger for reminders)",
    sql: `create table if not exists public.push_log (
  user_id uuid not null,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, dedupe_key)
);
alter table public.push_log enable row level security;`,
  },
  {
    key: "feedback",
    label: "feedback (user feedback → DailyOS Support)",
    sql: `create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  email text,
  message text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;`,
  },
  {
    key: "survey_responses",
    label: "survey_responses (mini-survey answers → DailyOS Support)",
    sql: `create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  email text,
  -- multiple-choice (single-select) answers
  q_frequency text,   -- how often they use DailyOS
  q_helpful text,     -- how much it has helped
  q_recommend text,   -- likelihood to recommend
  -- open-ended answers (kept verbatim)
  q_improve text,
  q_love text,
  -- raw payload for forward-compatibility if questions change
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.survey_responses enable row level security;
create index if not exists survey_responses_created_idx
  on public.survey_responses (created_at desc);`,
  },
  {
    key: "feedback_replies",
    label: "feedback_replies (Support replies + owner approval)",
    sql: `create table if not exists public.feedback_replies (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedback(id) on delete cascade,
  author_email text,                          -- which admin drafted it
  to_email text,                              -- recipient (feedback author) snapshot
  body text not null,
  status text not null default 'pending',     -- pending | approved | declined
  sent boolean not null default false,
  send_error text,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.feedback_replies enable row level security;
create index if not exists feedback_replies_status_idx
  on public.feedback_replies (status, created_at desc);`,
  },
  {
    key: "admin_messages",
    label: "admin_messages (owner ↔ Leo comms in Admin)",
    sql: `create table if not exists public.admin_messages (
  id uuid primary key default gen_random_uuid(),
  author_email text not null,
  body text not null,
  read_by jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_messages enable row level security;
create index if not exists admin_messages_created_idx
  on public.admin_messages (created_at desc);`,
  },
  {
    key: "bug_reports",
    label: "bug_reports (in-app Report Bug → DailyOS Support)",
    sql: `create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  email text,
  description text not null,
  page_url text,        -- where they hit the bug
  user_agent text,      -- device / browser
  app_version text,     -- the deployed version at report time
  status text not null default 'open',   -- open | resolved
  created_at timestamptz not null default now()
);
alter table public.bug_reports enable row level security;
create index if not exists bug_reports_status_idx
  on public.bug_reports (status, created_at desc);`,
  },
];

/** Every migration joined into one script. */
export const SETUP_SQL = MIGRATIONS.map(
  (m) => `-- ${m.label}\n${m.sql}`,
).join("\n\n");

/** Tables Base checks for on the dashboard "setup health" panel. */
export const HEALTH_TABLES = [
  "inbox_items",
  "extracted_tasks",
  "calendar_events",
  "notes",
  "vault_items",
  "push_subscriptions",
  "reward_codes",
  "user_state",
  "app_config",
  "admin_audit",
  "admin_reminders",
  "scheduled_pushes",
  "push_log",
  "feedback",
  "survey_responses",
  "feedback_replies",
  "admin_messages",
  "bug_reports",
];
