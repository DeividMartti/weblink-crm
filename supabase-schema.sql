-- CRM Weblink: estado sincronizado, mensagens do painel e fila de entrada para o chat.
create table if not exists public.crm_state (
  id text primary key check (id = 'shared'),
  payload jsonb not null default '{"projects":[],"tasks":[],"messages":[],"activity":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_chat_messages (
  id uuid primary key default gen_random_uuid(),
  sender text not null default 'Painel CRM',
  message text not null check (char_length(message) between 1 and 4000),
  project_id text,
  created_at timestamptz not null default now(),
  forwarded_at timestamptz
);

alter table public.crm_state enable row level security;
alter table public.crm_chat_messages enable row level security;

-- MVP single-team setup. Replace with authenticated policies before inviting external users.
drop policy if exists "crm state team access" on public.crm_state;
create policy "crm state team access" on public.crm_state for all to anon, authenticated using (true) with check (true);
drop policy if exists "crm messages team access" on public.crm_chat_messages;
create policy "crm messages team access" on public.crm_chat_messages for all to anon, authenticated using (true) with check (true);

alter table public.crm_state replica identity full;
alter table public.crm_chat_messages replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.crm_state;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.crm_chat_messages;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
