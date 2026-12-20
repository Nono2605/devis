-- Phase 1 : sécurité. Seuls les membres (table members) lisent et écrivent.
-- members et settings ne sont modifiables que par un owner. Relançable.

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid())
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid() and role = 'owner')
$$;

alter table public.members enable row level security;
alter table public.settings enable row level security;
alter table public.counters enable row level security;
alter table public.clients enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_lines enable row level security;
alter table public.quote_events enable row level security;
alter table public.quote_photos enable row level security;

-- members
drop policy if exists members_select on public.members;
create policy members_select on public.members for select to authenticated using (public.is_member());
drop policy if exists members_owner_insert on public.members;
create policy members_owner_insert on public.members for insert to authenticated with check (public.is_owner());
drop policy if exists members_owner_update on public.members;
create policy members_owner_update on public.members for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists members_owner_delete on public.members;
create policy members_owner_delete on public.members for delete to authenticated using (public.is_owner());

-- settings : lecture membres, écriture owner
drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings for select to authenticated using (public.is_member());
drop policy if exists settings_owner_update on public.settings;
create policy settings_owner_update on public.settings for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists settings_owner_insert on public.settings;
create policy settings_owner_insert on public.settings for insert to authenticated with check (public.is_owner());

-- counters : lecture seule ; l'incrément passe par next_number()
drop policy if exists counters_select on public.counters;
create policy counters_select on public.counters for select to authenticated using (public.is_member());

-- clients : membres (pas de suppression pour l'instant)
drop policy if exists clients_select on public.clients;
create policy clients_select on public.clients for select to authenticated using (public.is_member());
drop policy if exists clients_insert on public.clients;
create policy clients_insert on public.clients for insert to authenticated with check (public.is_member());
drop policy if exists clients_update on public.clients;
create policy clients_update on public.clients for update to authenticated
  using (public.is_member()) with check (public.is_member());

-- quotes : suppression seulement d'un brouillon jamais envoyé
drop policy if exists quotes_select on public.quotes;
create policy quotes_select on public.quotes for select to authenticated using (public.is_member());
drop policy if exists quotes_insert on public.quotes;
create policy quotes_insert on public.quotes for insert to authenticated with check (public.is_member());
drop policy if exists quotes_update on public.quotes;
create policy quotes_update on public.quotes for update to authenticated
  using (public.is_member()) with check (public.is_member());
drop policy if exists quotes_delete_draft on public.quotes;
create policy quotes_delete_draft on public.quotes for delete to authenticated
  using (public.is_member() and status = 'brouillon' and sent_at is null);

-- quote_lines
drop policy if exists quote_lines_all on public.quote_lines;
create policy quote_lines_all on public.quote_lines for all to authenticated
  using (public.is_member()) with check (public.is_member());

-- quote_events : ajout et lecture seulement, jamais de modification ni de suppression
drop policy if exists quote_events_select on public.quote_events;
create policy quote_events_select on public.quote_events for select to authenticated using (public.is_member());
drop policy if exists quote_events_insert on public.quote_events;
create policy quote_events_insert on public.quote_events for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());

-- quote_photos
drop policy if exists quote_photos_all on public.quote_photos;
create policy quote_photos_all on public.quote_photos for all to authenticated
  using (public.is_member()) with check (public.is_member());

-- Rien pour les visiteurs non connectés
revoke all on all tables in schema public from anon;
