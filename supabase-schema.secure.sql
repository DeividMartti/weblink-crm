-- Weblink CRM: schema aplicado no projeto Supabase em 06/12/2026.
-- O workspace inicial foi criado. Membership depende de um usuário no Supabase Auth.
-- A aplicação ainda não está conectada a este banco.
create extension if not exists pgcrypto;

create table if not exists public.crm_workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.crm_memberships (
  workspace_id uuid not null references public.crm_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key(workspace_id,user_id)
);
create table if not exists public.crm_leads (
  id text primary key,
  workspace_id uuid not null references public.crm_workspaces(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_leads_workspace_idx on public.crm_leads(workspace_id);
create table if not exists public.crm_custom_fields (
  id text primary key,
  workspace_id uuid not null references public.crm_workspaces(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.crm_activities (
  id text primary key,
  workspace_id uuid not null references public.crm_workspaces(id) on delete cascade,
  lead_id text,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists public.crm_events (
  id text primary key,
  workspace_id uuid not null references public.crm_workspaces(id) on delete cascade,
  lead_id text,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.crm_views (
  id text primary key,
  workspace_id uuid not null references public.crm_workspaces(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.crm_preferences (
  workspace_id uuid not null references public.crm_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key(workspace_id,user_id)
);

create or replace function public.crm_is_member(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crm_memberships m where m.workspace_id=target and m.user_id=(select auth.uid()))
$$;
create or replace function public.crm_can_edit(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crm_memberships m where m.workspace_id=target and m.user_id=(select auth.uid()) and m.role in ('owner','admin','editor'))
$$;
revoke all on function public.crm_is_member(uuid) from public, anon;
revoke all on function public.crm_can_edit(uuid) from public, anon;
grant execute on function public.crm_is_member(uuid) to authenticated;
grant execute on function public.crm_can_edit(uuid) to authenticated;

alter table public.crm_workspaces enable row level security;
alter table public.crm_memberships enable row level security;
alter table public.crm_leads enable row level security;
alter table public.crm_custom_fields enable row level security;
alter table public.crm_activities enable row level security;
alter table public.crm_events enable row level security;
alter table public.crm_views enable row level security;
alter table public.crm_preferences enable row level security;

drop policy if exists crm_workspace_member_read on public.crm_workspaces;
create policy crm_workspace_member_read on public.crm_workspaces for select to authenticated using (public.crm_is_member(id));
drop policy if exists crm_membership_member_read on public.crm_memberships;
create policy crm_membership_member_read on public.crm_memberships for select to authenticated using (public.crm_is_member(workspace_id));
-- Membership administration is intentionally manual/server-side; clients cannot add themselves.

do $$ declare t text; begin
  foreach t in array array['crm_leads','crm_custom_fields','crm_activities','crm_events','crm_views'] loop
    execute format('drop policy if exists %I on public.%I', t||'_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.crm_is_member(workspace_id))', t||'_read', t);
    execute format('drop policy if exists %I on public.%I', t||'_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.crm_can_edit(workspace_id))', t||'_insert', t);
    execute format('drop policy if exists %I on public.%I', t||'_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.crm_can_edit(workspace_id)) with check (public.crm_can_edit(workspace_id))', t||'_update', t);
    execute format('drop policy if exists %I on public.%I', t||'_delete', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.crm_can_edit(workspace_id))', t||'_delete', t);
  end loop;
end $$;
drop policy if exists crm_preferences_owner on public.crm_preferences;
create policy crm_preferences_owner on public.crm_preferences for all to authenticated using (user_id=(select auth.uid()) and public.crm_is_member(workspace_id)) with check (user_id=(select auth.uid()) and public.crm_is_member(workspace_id));

revoke all on public.crm_workspaces, public.crm_memberships, public.crm_leads,
  public.crm_custom_fields, public.crm_activities, public.crm_events,
  public.crm_views, public.crm_preferences from anon, public;
grant select on public.crm_workspaces, public.crm_memberships to authenticated;
grant select, insert, update, delete on public.crm_leads, public.crm_custom_fields,
  public.crm_activities, public.crm_events, public.crm_views to authenticated;
grant select, insert, update, delete on public.crm_preferences to authenticated;

-- Não há políticas para anon. Os arquivos devem usar bucket privado com políticas
-- vinculadas ao workspace; não criar bucket público para documentos de clientes.
