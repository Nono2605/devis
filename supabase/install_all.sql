-- FICHIER GÉNÉRÉ par « npm run db:bundle » : ne pas modifier à la main.
-- Toutes les migrations, dans l'ordre. À coller en une fois dans Supabase → SQL Editor → Run.
-- Peut être relancé sans erreur.

-- ===== 20261220090000_schema.sql =====
-- Phase 1 : schéma structuré (clients, devis, lignes, événements, photos, paramètres, compteurs).
-- Relançable sans erreur. Aucune donnée n'est supprimée.

create extension if not exists pgcrypto;

-- Ancienne version : une table quotes(data jsonb). Si elle existe, on la renomme
-- (sans rien supprimer) pour laisser la place au nouveau schéma.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'quotes' and column_name = 'data'
  ) and not exists (
    select 1 from information_schema.tables where table_schema = 'public' and table_name = 'quotes_legacy'
  ) then
    alter table public.quotes rename to quotes_legacy;
  end if;
end $$;

create table if not exists public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'staff')),
  name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.counters (
  key text primary key,
  year int not null,
  value int not null default 0
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  phone text not null default '',
  -- chiffres seuls, pour retrouver « 079 123 45 67 » en tapant « 0791234 »
  phone_digits text generated always as (regexp_replace(phone, '\D', '', 'g')) stored,
  email text not null default '',
  address text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  client_id uuid references public.clients (id) on delete restrict,
  status text not null default 'brouillon'
    check (status in ('brouillon', 'envoye', 'relance', 'accepte', 'refuse', 'annule')),
  origin_address text not null default '',
  origin_floor text not null default '',
  origin_elevator boolean not null default false,
  dest_address text not null default '',
  dest_floor text not null default '',
  dest_elevator boolean not null default false,
  move_date date,
  volume text not null default '',
  notes text not null default '',
  discount numeric(10, 2) not null default 0,
  vat_rate numeric(4, 2),
  total_ht numeric(10, 2) not null default 0,
  total_vat numeric(10, 2) not null default 0,
  total numeric(10, 2) not null default 0,
  valid_until date,
  sent_at timestamptz,
  accepted_at timestamptz,
  refused_at timestamptz,
  cancelled_at timestamptz,
  public_token text unique,
  source text not null default 'manual' check (source in ('manual', 'site', 'whatsapp')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);

create table if not exists public.quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  position int not null default 0,
  description text not null default '',
  quantity numeric(10, 2) not null default 0,
  unit text not null default '',
  unit_price numeric(10, 2) not null default 0
);

create table if not exists public.quote_events (
  id bigserial primary key,
  quote_id uuid not null references public.quotes (id) on delete cascade,
  type text not null check (type in (
    'created', 'edited', 'sent', 'reminder', 'accepted', 'refused',
    'cancelled', 'reopened', 'invoiced', 'note'
  )),
  channel text check (channel in ('whatsapp', 'email', 'share', 'phone')),
  message text,
  meta jsonb,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);

create table if not exists public.quote_photos (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  storage_path text not null,
  caption text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists quotes_status_idx on public.quotes (status);
create index if not exists quotes_client_id_idx on public.quotes (client_id);
create index if not exists quotes_updated_at_idx on public.quotes (updated_at desc);
create index if not exists clients_name_idx on public.clients (lower(name));
create index if not exists clients_phone_idx on public.clients (phone);
create index if not exists clients_phone_digits_idx on public.clients (phone_digits);
create index if not exists quote_lines_quote_idx on public.quote_lines (quote_id, position);
create index if not exists quote_events_quote_idx on public.quote_events (quote_id, created_at);
create index if not exists quote_photos_quote_idx on public.quote_photos (quote_id);

-- updated_at automatique
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists clients_touch on public.clients;
create trigger clients_touch before update on public.clients
  for each row execute function public.touch_updated_at();
drop trigger if exists quotes_touch on public.quotes;
create trigger quotes_touch before update on public.quotes
  for each row execute function public.touch_updated_at();
drop trigger if exists settings_touch on public.settings;
create trigger settings_touch before update on public.settings
  for each row execute function public.touch_updated_at();

-- ===== 20261220090100_rls.sql =====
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

-- ===== 20261220090200_functions.sql =====
-- Phase 1 : numérotation atomique, création et enregistrement des devis. Relançable.

-- next_number('quote') → D-2027-001 ; next_number('invoice') → F-2027-0001.
-- Repart à 1 chaque année (heure de Zurich). Atomique : la ligne du compteur est
-- verrouillée par l'upsert jusqu'à la fin de la transaction, donc pas de doublon ;
-- si la transaction échoue, l'incrément est annulé (pas de trou).
create or replace function public.next_number(p_key text) returns text
language plpgsql security definer set search_path = public as $$
declare
  y int := extract(year from (now() at time zone 'Europe/Zurich'))::int;
  v int;
  width int;
  prefix text;
begin
  if not public.is_member() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  case p_key
    when 'quote' then prefix := 'D'; width := 3;
    when 'invoice' then prefix := 'F'; width := 4;
    else raise exception 'Compteur inconnu : %', p_key;
  end case;

  insert into public.counters as c (key, year, value) values (p_key, y, 1)
  on conflict (key) do update
    set value = case when c.year = excluded.year then c.value + 1 else 1 end,
        year = excluded.year
  returning value into v;

  return format('%s-%s-%s', prefix, y, lpad(v::text, greatest(width, length(v::text)), '0'));
end $$;

-- Recale un compteur sur le plus grand numéro existant de l'année (après un import).
create or replace function public.sync_quote_counter() returns void
language plpgsql security definer set search_path = public as $$
declare
  y int := extract(year from (now() at time zone 'Europe/Zurich'))::int;
  m int;
begin
  if not public.is_member() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select coalesce(max(substring(number from '^D-\d{4}-(\d+)$')::int), 0) into m
  from public.quotes where number like format('D-%s-%%', y);
  insert into public.counters as c (key, year, value) values ('quote', y, m)
  on conflict (key) do update
    set value = greatest(case when c.year = excluded.year then c.value else 0 end, excluded.value),
        year = excluded.year;
end $$;

-- Crée un devis numéroté + l'événement « created », en une transaction.
-- security invoker : la RLS s'applique.
create or replace function public.create_quote(p jsonb default '{}'::jsonb) returns public.quotes
language plpgsql security invoker set search_path = public as $$
declare
  q public.quotes;
begin
  insert into public.quotes (number, client_id, vat_rate, valid_until, source)
  values (
    public.next_number('quote'),
    nullif(p->>'client_id', '')::uuid,
    nullif(p->>'vat_rate', '')::numeric,
    nullif(p->>'valid_until', '')::date,
    coalesce(nullif(p->>'source', ''), 'manual')
  )
  returning * into q;
  insert into public.quote_events (quote_id, type) values (q.id, 'created');
  return q;
end $$;

-- Enregistre un devis et ses lignes en une transaction (lignes absentes supprimées).
create or replace function public.save_quote(p jsonb) returns public.quotes
language plpgsql security invoker set search_path = public as $$
declare
  q public.quotes;
  lines jsonb := coalesce(p->'lines', '[]'::jsonb);
begin
  update public.quotes set
    client_id = nullif(p->>'client_id', '')::uuid,
    status = p->>'status',
    origin_address = coalesce(p->>'origin_address', ''),
    origin_floor = coalesce(p->>'origin_floor', ''),
    origin_elevator = coalesce((p->>'origin_elevator')::boolean, false),
    dest_address = coalesce(p->>'dest_address', ''),
    dest_floor = coalesce(p->>'dest_floor', ''),
    dest_elevator = coalesce((p->>'dest_elevator')::boolean, false),
    move_date = nullif(p->>'move_date', '')::date,
    volume = coalesce(p->>'volume', ''),
    notes = coalesce(p->>'notes', ''),
    discount = coalesce((p->>'discount')::numeric, 0),
    vat_rate = nullif(p->>'vat_rate', '')::numeric,
    total_ht = coalesce((p->>'total_ht')::numeric, 0),
    total_vat = coalesce((p->>'total_vat')::numeric, 0),
    total = coalesce((p->>'total')::numeric, 0),
    valid_until = nullif(p->>'valid_until', '')::date,
    sent_at = nullif(p->>'sent_at', '')::timestamptz,
    accepted_at = nullif(p->>'accepted_at', '')::timestamptz,
    refused_at = nullif(p->>'refused_at', '')::timestamptz,
    cancelled_at = nullif(p->>'cancelled_at', '')::timestamptz
  where id = (p->>'id')::uuid
  returning * into q;

  if not found then
    raise exception 'Devis introuvable' using errcode = 'P0002';
  end if;

  delete from public.quote_lines ql
  where ql.quote_id = q.id
    and ql.id not in (select (l->>'id')::uuid from jsonb_array_elements(lines) l where l ? 'id');

  insert into public.quote_lines (id, quote_id, position, description, quantity, unit, unit_price)
  select
    coalesce(nullif(l->>'id', '')::uuid, gen_random_uuid()),
    q.id,
    (ord - 1)::int,
    coalesce(l->>'description', ''),
    coalesce((l->>'quantity')::numeric, 0),
    coalesce(l->>'unit', ''),
    coalesce((l->>'unit_price')::numeric, 0)
  from jsonb_array_elements(lines) with ordinality as t(l, ord)
  on conflict (id) do update set
    position = excluded.position,
    description = excluded.description,
    quantity = excluded.quantity,
    unit = excluded.unit,
    unit_price = excluded.unit_price
  where public.quote_lines.quote_id = q.id;

  return q;
end $$;

revoke execute on function public.next_number(text) from public, anon;
revoke execute on function public.sync_quote_counter() from public, anon;
revoke execute on function public.create_quote(jsonb) from public, anon;
revoke execute on function public.save_quote(jsonb) from public, anon;
grant execute on function public.next_number(text) to authenticated;
grant execute on function public.sync_quote_counter() to authenticated;
grant execute on function public.create_quote(jsonb) to authenticated;
grant execute on function public.save_quote(jsonb) to authenticated;

-- ===== 20261220120000_reminders.sql =====
-- Phase 2 : options de relance par devis. Ajout de colonnes seulement (rien n'est modifié ni supprimé).
-- Relançable.

alter table public.quotes add column if not exists no_reminder boolean not null default false;
alter table public.quotes add column if not exists auto_reminder boolean not null default false;

-- Devis à examiner par la relance automatique
create index if not exists quotes_auto_reminder_idx on public.quotes (status)
  where auto_reminder and not no_reminder;

-- save_quote : prend en compte les deux nouvelles options (le reste est inchangé)
create or replace function public.save_quote(p jsonb) returns public.quotes
language plpgsql security invoker set search_path = public as $$
declare
  q public.quotes;
  lines jsonb := coalesce(p->'lines', '[]'::jsonb);
begin
  update public.quotes set
    client_id = nullif(p->>'client_id', '')::uuid,
    status = p->>'status',
    origin_address = coalesce(p->>'origin_address', ''),
    origin_floor = coalesce(p->>'origin_floor', ''),
    origin_elevator = coalesce((p->>'origin_elevator')::boolean, false),
    dest_address = coalesce(p->>'dest_address', ''),
    dest_floor = coalesce(p->>'dest_floor', ''),
    dest_elevator = coalesce((p->>'dest_elevator')::boolean, false),
    move_date = nullif(p->>'move_date', '')::date,
    volume = coalesce(p->>'volume', ''),
    notes = coalesce(p->>'notes', ''),
    discount = coalesce((p->>'discount')::numeric, 0),
    vat_rate = nullif(p->>'vat_rate', '')::numeric,
    total_ht = coalesce((p->>'total_ht')::numeric, 0),
    total_vat = coalesce((p->>'total_vat')::numeric, 0),
    total = coalesce((p->>'total')::numeric, 0),
    valid_until = nullif(p->>'valid_until', '')::date,
    sent_at = nullif(p->>'sent_at', '')::timestamptz,
    accepted_at = nullif(p->>'accepted_at', '')::timestamptz,
    refused_at = nullif(p->>'refused_at', '')::timestamptz,
    cancelled_at = nullif(p->>'cancelled_at', '')::timestamptz,
    no_reminder = coalesce((p->>'no_reminder')::boolean, no_reminder),
    auto_reminder = coalesce((p->>'auto_reminder')::boolean, auto_reminder)
  where id = (p->>'id')::uuid
  returning * into q;

  if not found then
    raise exception 'Devis introuvable' using errcode = 'P0002';
  end if;

  delete from public.quote_lines ql
  where ql.quote_id = q.id
    and ql.id not in (select (l->>'id')::uuid from jsonb_array_elements(lines) l where l ? 'id');

  insert into public.quote_lines (id, quote_id, position, description, quantity, unit, unit_price)
  select
    coalesce(nullif(l->>'id', '')::uuid, gen_random_uuid()),
    q.id,
    (ord - 1)::int,
    coalesce(l->>'description', ''),
    coalesce((l->>'quantity')::numeric, 0),
    coalesce(l->>'unit', ''),
    coalesce((l->>'unit_price')::numeric, 0)
  from jsonb_array_elements(lines) with ordinality as t(l, ord)
  on conflict (id) do update set
    position = excluded.position,
    description = excluded.description,
    quantity = excluded.quantity,
    unit = excluded.unit,
    unit_price = excluded.unit_price
  where public.quote_lines.quote_id = q.id;

  return q;
end $$;

revoke execute on function public.save_quote(jsonb) from public, anon;
grant execute on function public.save_quote(jsonb) to authenticated;

-- ===== 20261221090000_invoices.sql =====
-- Phase 3 : factures et avoirs avec QR-facture suisse. Relançable sans erreur.
--
-- Une facture (ou un avoir) commence en brouillon (status = 'draft', sans numéro), modifiable.
-- issue_invoice() lui donne son numéro (F-AAAA-NNNN, avoir A-AAAA-NNNN), fige le snapshot
-- et calcule la référence de paiement. Ensuite, la base refuse toute modification du contenu :
-- seuls « payée / non payée » et l'annulation par un avoir restent possibles.
-- Une facture émise ne se supprime jamais (conservation 10 ans).

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'invoice' check (kind in ('invoice', 'credit_note')),
  number text unique,
  quote_id uuid references public.quotes (id) on delete restrict,
  client_id uuid references public.clients (id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'issued', 'paid', 'cancelled')),
  issue_date date,
  due_date date,
  paid_at date,
  -- copie figée à l'émission : entreprise, banque, client, lignes, totaux, TVA, textes
  snapshot jsonb not null default '{}'::jsonb,
  total numeric(10, 2) not null default 0,
  qr_reference text,
  credit_note_for uuid references public.invoices (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  constraint invoices_number_when_issued check ((status = 'draft') = (number is null)),
  constraint invoices_paid_at check ((status = 'paid') = (paid_at is not null)),
  constraint invoices_credit_note check ((kind = 'credit_note') = (credit_note_for is not null))
);

create index if not exists invoices_status_idx on public.invoices (status);
create index if not exists invoices_client_idx on public.invoices (client_id);
create index if not exists invoices_quote_idx on public.invoices (quote_id);
create index if not exists invoices_issue_date_idx on public.invoices (issue_date);

create table if not exists public.invoice_events (
  id bigserial primary key,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  type text not null check (type in (
    'created', 'issued', 'sent', 'payment_reminder', 'paid', 'unpaid', 'cancelled', 'note'
  )),
  channel text check (channel in ('whatsapp', 'email', 'share', 'phone')),
  message text,
  meta jsonb,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists invoice_events_invoice_idx on public.invoice_events (invoice_id, created_at);

drop trigger if exists invoices_touch on public.invoices;
create trigger invoices_touch before update on public.invoices
  for each row execute function public.touch_updated_at();

-- Numérotation : ajoute le compteur des avoirs (A-AAAA-NNNN).
create or replace function public.next_number(p_key text) returns text
language plpgsql security definer set search_path = public as $$
declare
  y int := extract(year from (now() at time zone 'Europe/Zurich'))::int;
  v int;
  width int;
  prefix text;
begin
  if not public.is_member() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  case p_key
    when 'quote' then prefix := 'D'; width := 3;
    when 'invoice' then prefix := 'F'; width := 4;
    when 'credit_note' then prefix := 'A'; width := 4;
    else raise exception 'Compteur inconnu : %', p_key;
  end case;

  insert into public.counters as c (key, year, value) values (p_key, y, 1)
  on conflict (key) do update
    set value = case when c.year = excluded.year then c.value + 1 else 1 end,
        year = excluded.year
  returning value into v;

  return format('%s-%s-%s', prefix, y, lpad(v::text, greatest(width, length(v::text)), '0'));
end $$;

-- Référence de paiement à partir du numéro (chiffres : année + séquence, ex. 20260001).
--  - QR-IBAN (IID 30000–31999) : référence QR (QRR), 26 chiffres + chiffre de contrôle modulo 10 récursif.
--  - IBAN ordinaire : référence créancier ISO 11649 (SCOR) « RFxx… ».
--  - Sans IBAN : pas de référence.
-- Même calcul que src/lib/invoices.ts (invoiceReference).
create or replace function public.invoice_reference(p_number text, p_iban text) returns text
language plpgsql immutable set search_path = public as $$
declare
  digits text := regexp_replace(coalesce(p_number, ''), '\D', '', 'g');
  iban text := upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g'));
  tbl int[] := array[0, 9, 4, 6, 8, 2, 7, 1, 3, 5];
  body text;
  carry int := 0;
  i int;
begin
  if digits = '' or iban = '' then
    return null;
  end if;
  if iban ~ '^(CH|LI)\d{2}3[01]\d{3}' then
    body := lpad(digits, 26, '0');
    for i in 1..26 loop
      carry := tbl[((carry + substr(body, i, 1)::int) % 10) + 1];
    end loop;
    return body || ((10 - carry) % 10)::text;
  end if;
  -- ISO 11649 : RF = 27 15, contrôle = 98 - (corps || 2715 00) mod 97
  return 'RF' || lpad((98 - mod((digits || '271500')::numeric, 97))::int::text, 2, '0') || digits;
end $$;

-- Garde-fou : une facture émise ne se modifie plus.
create or replace function public.guard_invoice() returns trigger
language plpgsql set search_path = public as $$
declare
  rpc boolean := coalesce(current_setting('app.invoice_rpc', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Une facture émise ne peut pas être supprimée.' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.number is not null or new.qr_reference is not null then
      raise exception 'Une facture est créée en brouillon.' using errcode = '42501';
    end if;
    return new;
  end if;

  -- UPDATE
  if old.kind <> new.kind or old.credit_note_for is distinct from new.credit_note_for
     or old.created_at <> new.created_at or old.created_by is distinct from new.created_by then
    raise exception 'Champ non modifiable.' using errcode = '42501';
  end if;

  if old.status = 'draft' then
    if new.status = 'draft' then
      if new.number is not null or new.qr_reference is not null then
        raise exception 'Numéro attribué uniquement à l''émission.' using errcode = '42501';
      end if;
      return new;
    end if;
    if new.status = 'issued' and rpc then
      return new;
    end if;
    raise exception 'Émission uniquement via issue_invoice().' using errcode = '42501';
  end if;

  if old.status = 'cancelled' then
    raise exception 'Facture annulée : plus aucune modification possible.' using errcode = '42501';
  end if;

  if old.number is distinct from new.number or old.quote_id is distinct from new.quote_id
     or old.client_id is distinct from new.client_id or old.issue_date is distinct from new.issue_date
     or old.due_date is distinct from new.due_date or old.snapshot is distinct from new.snapshot
     or old.total is distinct from new.total or old.qr_reference is distinct from new.qr_reference then
    raise exception 'Facture émise : modification interdite. Corrigez-la par un avoir.' using errcode = '42501';
  end if;

  if new.status = old.status then
    return new; -- par ex. correction de la date de paiement
  end if;
  if new.status = 'cancelled' and rpc then
    return new; -- annulation par l'émission d'un avoir
  end if;
  if old.kind = 'invoice' and ((old.status = 'issued' and new.status = 'paid')
                               or (old.status = 'paid' and new.status = 'issued')) then
    return new;
  end if;
  raise exception 'Changement de statut interdit (% → %).', old.status, new.status using errcode = '42501';
end $$;

drop trigger if exists invoices_guard on public.invoices;
create trigger invoices_guard before insert or update or delete on public.invoices
  for each row execute function public.guard_invoice();

-- Émet une facture ou un avoir : numéro, snapshot figé, référence, événements. Une transaction.
-- security invoker : la RLS s'applique.
create or replace function public.issue_invoice(
  p_id uuid, p_snapshot jsonb, p_issue_date date, p_due_date date
) returns public.invoices
language plpgsql security invoker set search_path = public as $$
declare
  inv public.invoices;
  credited public.invoices;
  num text;
begin
  select * into inv from public.invoices where id = p_id for update;
  if not found then
    raise exception 'Facture introuvable' using errcode = 'P0002';
  end if;
  if inv.status <> 'draft' then
    raise exception 'Cette facture est déjà émise.' using errcode = '42501';
  end if;
  if inv.kind = 'credit_note' then
    select * into credited from public.invoices where id = inv.credit_note_for for update;
    if not found or credited.status not in ('issued', 'paid') then
      raise exception 'L''avoir doit porter sur une facture émise.' using errcode = '42501';
    end if;
  end if;

  num := public.next_number(inv.kind);
  perform set_config('app.invoice_rpc', 'on', true);

  update public.invoices set
    status = 'issued',
    number = num,
    issue_date = coalesce(p_issue_date, (now() at time zone 'Europe/Zurich')::date),
    due_date = case when inv.kind = 'invoice' then p_due_date end,
    snapshot = coalesce(p_snapshot, inv.snapshot),
    total = coalesce((p_snapshot -> 'totals' ->> 'total')::numeric, inv.total),
    qr_reference = case when inv.kind = 'invoice'
                        then public.invoice_reference(num, p_snapshot -> 'bank' ->> 'iban') end
  where id = p_id
  returning * into inv;

  insert into public.invoice_events (invoice_id, type, message) values (inv.id, 'issued', num);

  if inv.kind = 'invoice' and inv.quote_id is not null then
    insert into public.quote_events (quote_id, type, message) values (inv.quote_id, 'invoiced', 'Facture ' || num);
  end if;

  if inv.kind = 'credit_note' then
    update public.invoices set status = 'cancelled', paid_at = null where id = credited.id;
    insert into public.invoice_events (invoice_id, type, message, meta)
    values (credited.id, 'cancelled', 'Avoir ' || num, jsonb_build_object('credit_note', inv.id));
  end if;

  perform set_config('app.invoice_rpc', 'off', true);
  return inv;
end $$;

-- Marque une facture payée (date) ou non payée (null), avec l'événement.
create or replace function public.set_invoice_paid(p_id uuid, p_paid_at date) returns public.invoices
language plpgsql security invoker set search_path = public as $$
declare
  inv public.invoices;
begin
  update public.invoices set
    status = case when p_paid_at is null then 'issued' else 'paid' end,
    paid_at = p_paid_at
  where id = p_id
  returning * into inv;
  if not found then
    raise exception 'Facture introuvable' using errcode = 'P0002';
  end if;
  insert into public.invoice_events (invoice_id, type, message)
  values (inv.id, case when p_paid_at is null then 'unpaid' else 'paid' end, to_char(p_paid_at, 'DD.MM.YYYY'));
  return inv;
end $$;

-- invoices_paid_at exige paid_at null pour une facture annulée par un avoir
-- (l'annulation remet paid_at à null, voir issue_invoice).

-- RLS
alter table public.invoices enable row level security;
alter table public.invoice_events enable row level security;

drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to authenticated using (public.is_member());
drop policy if exists invoices_insert on public.invoices;
create policy invoices_insert on public.invoices for insert to authenticated with check (public.is_member());
drop policy if exists invoices_update on public.invoices;
create policy invoices_update on public.invoices for update to authenticated
  using (public.is_member()) with check (public.is_member());
drop policy if exists invoices_delete_draft on public.invoices;
create policy invoices_delete_draft on public.invoices for delete to authenticated
  using (public.is_member() and status = 'draft');

drop policy if exists invoice_events_select on public.invoice_events;
create policy invoice_events_select on public.invoice_events for select to authenticated using (public.is_member());
drop policy if exists invoice_events_insert on public.invoice_events;
create policy invoice_events_insert on public.invoice_events for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());

revoke all on public.invoices, public.invoice_events from anon;
revoke all on sequence public.invoice_events_id_seq from anon;
grant select, insert, update, delete on public.invoices to authenticated;
grant select, insert on public.invoice_events to authenticated;
grant usage on sequence public.invoice_events_id_seq to authenticated;

revoke execute on function public.issue_invoice(uuid, jsonb, date, date) from public, anon;
revoke execute on function public.set_invoice_paid(uuid, date) from public, anon;
revoke execute on function public.invoice_reference(text, text) from public, anon;
grant execute on function public.issue_invoice(uuid, jsonb, date, date) to authenticated;
grant execute on function public.set_invoice_paid(uuid, date) to authenticated;
grant execute on function public.invoice_reference(text, text) to authenticated;

-- ===== 20261222090000_expenses.sql =====
-- Dépenses : tickets et justificatifs (photo dans le stockage privé « receipts »).
-- Relançable sans erreur ; ne supprime rien.

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null default current_date,
  -- montant TTC payé, au centime (un ticket de carburant n'est pas arrondi à 0.05)
  amount numeric(12, 2) not null check (amount > 0),
  -- TVA indiquée sur le ticket, facultative
  vat_amount numeric(12, 2) check (vat_amount is null or vat_amount >= 0),
  supplier text not null default '',
  category text not null default '',
  -- card : carte de l'entreprise · cash : espèces · transfer : virement / facture · personal : payé de sa poche
  payment text not null default 'card' check (payment in ('card', 'cash', 'transfer', 'personal')),
  reimbursed_at date,
  quote_id uuid references public.quotes (id) on delete set null,
  note text not null default '',
  photo_path text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_reimbursed_personal check (reimbursed_at is null or payment = 'personal')
);

create index if not exists expenses_spent_on_idx on public.expenses (spent_on desc);
create index if not exists expenses_quote_idx on public.expenses (quote_id);

drop trigger if exists expenses_touch on public.expenses;
create trigger expenses_touch before update on public.expenses
  for each row execute function public.touch_updated_at();

alter table public.expenses enable row level security;

drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to authenticated using (public.is_member());
drop policy if exists expenses_insert on public.expenses;
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
drop policy if exists expenses_update on public.expenses;
create policy expenses_update on public.expenses for update to authenticated
  using (public.is_member()) with check (public.is_member());
-- suppression : le patron, ou la personne qui a saisi le ticket
drop policy if exists expenses_delete on public.expenses;
create policy expenses_delete on public.expenses for delete to authenticated
  using (public.is_owner() or (public.is_member() and created_by = auth.uid()));

revoke all on public.expenses from anon;
grant select, insert, update, delete on public.expenses to authenticated;

-- Stockage privé des photos de tickets (lecture par URL signée uniquement)
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists receipts_select on storage.objects;
create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_member());
drop policy if exists receipts_insert on storage.objects;
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_member());
drop policy if exists receipts_delete on storage.objects;
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and public.is_member());

-- ===== 20261223090000_planning_hours.sql =====
-- Planning et heures : heure du rendez-vous sur le devis, heures de travail des employés.
-- Relançable sans erreur. Ajoute deux colonnes facultatives à quotes (aucune donnée modifiée).

alter table public.quotes add column if not exists move_time time;
alter table public.quotes add column if not exists move_end_time time;

-- save_quote : prend en compte l'heure du rendez-vous (le reste est inchangé)
create or replace function public.save_quote(p jsonb) returns public.quotes
language plpgsql security invoker set search_path = public as $$
declare
  q public.quotes;
  lines jsonb := coalesce(p->'lines', '[]'::jsonb);
begin
  update public.quotes set
    client_id = nullif(p->>'client_id', '')::uuid,
    status = p->>'status',
    origin_address = coalesce(p->>'origin_address', ''),
    origin_floor = coalesce(p->>'origin_floor', ''),
    origin_elevator = coalesce((p->>'origin_elevator')::boolean, false),
    dest_address = coalesce(p->>'dest_address', ''),
    dest_floor = coalesce(p->>'dest_floor', ''),
    dest_elevator = coalesce((p->>'dest_elevator')::boolean, false),
    move_date = nullif(p->>'move_date', '')::date,
    volume = coalesce(p->>'volume', ''),
    notes = coalesce(p->>'notes', ''),
    discount = coalesce((p->>'discount')::numeric, 0),
    vat_rate = nullif(p->>'vat_rate', '')::numeric,
    total_ht = coalesce((p->>'total_ht')::numeric, 0),
    total_vat = coalesce((p->>'total_vat')::numeric, 0),
    total = coalesce((p->>'total')::numeric, 0),
    valid_until = nullif(p->>'valid_until', '')::date,
    sent_at = nullif(p->>'sent_at', '')::timestamptz,
    accepted_at = nullif(p->>'accepted_at', '')::timestamptz,
    refused_at = nullif(p->>'refused_at', '')::timestamptz,
    cancelled_at = nullif(p->>'cancelled_at', '')::timestamptz,
    no_reminder = coalesce((p->>'no_reminder')::boolean, no_reminder),
    auto_reminder = coalesce((p->>'auto_reminder')::boolean, auto_reminder),
    -- heure du rendez-vous (facultative) ; absente du message = inchangée (anciennes versions de l'app)
    move_time = case when p ? 'move_time' then nullif(p->>'move_time', '')::time else move_time end,
    move_end_time = case when p ? 'move_end_time' then nullif(p->>'move_end_time', '')::time else move_end_time end
  where id = (p->>'id')::uuid
  returning * into q;

  if not found then
    raise exception 'Devis introuvable' using errcode = 'P0002';
  end if;

  delete from public.quote_lines ql
  where ql.quote_id = q.id
    and ql.id not in (select (l->>'id')::uuid from jsonb_array_elements(lines) l where l ? 'id');

  insert into public.quote_lines (id, quote_id, position, description, quantity, unit, unit_price)
  select
    coalesce(nullif(l->>'id', '')::uuid, gen_random_uuid()),
    q.id,
    (ord - 1)::int,
    coalesce(l->>'description', ''),
    coalesce((l->>'quantity')::numeric, 0),
    coalesce(l->>'unit', ''),
    coalesce((l->>'unit_price')::numeric, 0)
  from jsonb_array_elements(lines) with ordinality as t(l, ord)
  on conflict (id) do update set
    position = excluded.position,
    description = excluded.description,
    quantity = excluded.quantity,
    unit = excluded.unit,
    unit_price = excluded.unit_price
  where public.quote_lines.quote_id = q.id;

  return q;
end $$;

revoke execute on function public.save_quote(jsonb) from public, anon;
grant execute on function public.save_quote(jsonb) to authenticated;

-- Heures de travail (une ligne par employé et par journée ou intervention)
create table if not exists public.work_entries (
  id uuid primary key default gen_random_uuid(),
  work_date date not null,
  -- employé : identifiant de la liste de Paramètres → Équipe, et son nom au moment de la saisie
  employee_id text not null,
  employee_name text not null default '',
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 0 check (break_minutes >= 0 and break_minutes < 1440),
  quote_id uuid references public.quotes (id) on delete set null,
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint work_entries_times check (end_time > start_time),
  -- la pause est contrôlée seulement si la fin est après le début (sinon work_entries_times s'applique)
  constraint work_entries_break check (end_time <= start_time or break_minutes * interval '1 minute' < end_time - start_time)
);

create index if not exists work_entries_date_idx on public.work_entries (work_date desc);
create index if not exists work_entries_quote_idx on public.work_entries (quote_id);
create index if not exists work_entries_employee_idx on public.work_entries (employee_id, work_date);

drop trigger if exists work_entries_touch on public.work_entries;
create trigger work_entries_touch before update on public.work_entries
  for each row execute function public.touch_updated_at();

alter table public.work_entries enable row level security;

drop policy if exists work_entries_select on public.work_entries;
create policy work_entries_select on public.work_entries for select to authenticated using (public.is_member());
drop policy if exists work_entries_insert on public.work_entries;
create policy work_entries_insert on public.work_entries for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
-- modification et suppression : le patron, ou la personne qui a saisi les heures
drop policy if exists work_entries_update on public.work_entries;
create policy work_entries_update on public.work_entries for update to authenticated
  using (public.is_owner() or (public.is_member() and created_by = auth.uid()))
  with check (public.is_member());
drop policy if exists work_entries_delete on public.work_entries;
create policy work_entries_delete on public.work_entries for delete to authenticated
  using (public.is_owner() or (public.is_member() and created_by = auth.uid()));

revoke all on public.work_entries from anon;
grant select, insert, update, delete on public.work_entries to authenticated;

-- ===== 20261224090000_quote_lock.sql =====
-- Devis verrouillé dès qu'une de ses factures est payée.
-- Pour le modifier : annuler la facture par un avoir (elle passe « Annulée ») ou annuler le paiement,
-- puis modifier le devis et refaire une facture.
-- Additif : deux fonctions et trois triggers, aucune donnée ni colonne modifiée. Relançable.

-- Numéro de la facture payée qui verrouille le devis, ou null
create or replace function public.quote_lock(p_quote_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(number, 'payée')
  from public.invoices
  where quote_id = p_quote_id and kind = 'invoice' and status = 'paid'
  order by issue_date desc nulls last
  limit 1
$$;
revoke execute on function public.quote_lock(uuid) from public, anon;
grant execute on function public.quote_lock(uuid) to authenticated;

create or replace function public.guard_locked_quote() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  qid uuid;
  num text;
begin
  -- (des IF séparés : une expression CASE ferait lire new.quote_id sur la table quotes)
  if tg_table_name = 'quotes' then
    qid := old.id;
  elsif tg_op = 'INSERT' then
    qid := new.quote_id;
  else
    qid := old.quote_id;
  end if;
  num := public.quote_lock(qid);
  if num is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  -- Enregistrement sans changement réel (même contenu) : accepté
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'updated_at') = (to_jsonb(old) - 'updated_at') then
      return new;
    end if;
  end if;
  -- (IF imbriqués : new.quote_id n'existe pas sur la table quotes)
  if tg_op = 'INSERT' then
    if exists (
      select 1 from public.quote_lines l
      where l.id = new.id and l.quote_id = new.quote_id and l.position = new.position and l.description = new.description
        and l.quantity = new.quantity and l.unit = new.unit and l.unit_price = new.unit_price
    ) then
      return new;
    end if;
  end if;

  raise exception 'Devis verrouillé : la facture % est payée. Annulez-la par un avoir (ou annulez le paiement) pour modifier le devis.', num
    using errcode = 'P0001';
end $$;

drop trigger if exists quotes_locked on public.quotes;
create trigger quotes_locked before update on public.quotes
  for each row execute function public.guard_locked_quote();

drop trigger if exists quote_lines_locked on public.quote_lines;
create trigger quote_lines_locked before insert or update or delete on public.quote_lines
  for each row execute function public.guard_locked_quote();

-- ===== 20261225090000_reference_month.sql =====
-- Référence de paiement lisible : mois et année d'émission, puis numéro de la facture.
-- F-2026-0002 émise en décembre 2026 → RFcc 1226 0002 (cc = 2 chiffres de contrôle ISO 11649, obligatoires).
-- Avec un QR-IBAN : même suite de chiffres dans la référence QR (27 chiffres).
-- Les factures déjà émises gardent leur référence (elle est imprimée sur le bulletin QR et ne change jamais).
-- Additif : nouvelle fonction à 3 paramètres (l'ancienne à 2 paramètres reste), issue_invoice la prend.
-- Même calcul que src/lib/invoices.ts (referenceDigits, invoiceReference). Relançable.

create or replace function public.invoice_reference(p_number text, p_iban text, p_issue_date date) returns text
language plpgsql immutable set search_path = public as $$
declare
  m text[] := regexp_match(coalesce(p_number, ''), '^[A-Z]-(\d{4})-(\d+)$');
begin
  if m is null or p_issue_date is null then
    return public.invoice_reference(p_number, p_iban);
  end if;
  -- mois (2 chiffres) + année du numéro (2 chiffres) + séquence
  return public.invoice_reference(to_char(p_issue_date, 'MM') || right(m[1], 2) || m[2], p_iban);
end $$;

revoke execute on function public.invoice_reference(text, text, date) from public, anon;
grant execute on function public.invoice_reference(text, text, date) to authenticated;

create or replace function public.issue_invoice(
  p_id uuid, p_snapshot jsonb, p_issue_date date, p_due_date date
) returns public.invoices
language plpgsql security invoker set search_path = public as $$
declare
  inv public.invoices;
  credited public.invoices;
  num text;
begin
  select * into inv from public.invoices where id = p_id for update;
  if not found then
    raise exception 'Facture introuvable' using errcode = 'P0002';
  end if;
  if inv.status <> 'draft' then
    raise exception 'Cette facture est déjà émise.' using errcode = '42501';
  end if;
  if inv.kind = 'credit_note' then
    select * into credited from public.invoices where id = inv.credit_note_for for update;
    if not found or credited.status not in ('issued', 'paid') then
      raise exception 'L''avoir doit porter sur une facture émise.' using errcode = '42501';
    end if;
  end if;

  num := public.next_number(inv.kind);
  perform set_config('app.invoice_rpc', 'on', true);

  update public.invoices set
    status = 'issued',
    number = num,
    issue_date = coalesce(p_issue_date, (now() at time zone 'Europe/Zurich')::date),
    due_date = case when inv.kind = 'invoice' then p_due_date end,
    snapshot = coalesce(p_snapshot, inv.snapshot),
    total = coalesce((p_snapshot -> 'totals' ->> 'total')::numeric, inv.total),
    qr_reference = case when inv.kind = 'invoice'
                        then public.invoice_reference(num, p_snapshot -> 'bank' ->> 'iban',
                                                         coalesce(p_issue_date, (now() at time zone 'Europe/Zurich')::date)) end
  where id = p_id
  returning * into inv;

  insert into public.invoice_events (invoice_id, type, message) values (inv.id, 'issued', num);

  if inv.kind = 'invoice' and inv.quote_id is not null then
    insert into public.quote_events (quote_id, type, message) values (inv.quote_id, 'invoiced', 'Facture ' || num);
  end if;

  if inv.kind = 'credit_note' then
    update public.invoices set status = 'cancelled', paid_at = null where id = credited.id;
    insert into public.invoice_events (invoice_id, type, message, meta)
    values (credited.id, 'cancelled', 'Avoir ' || num, jsonb_build_object('credit_note', inv.id));
  end if;

  perform set_config('app.invoice_rpc', 'off', true);
  return inv;
end $$;

revoke execute on function public.issue_invoice(uuid, jsonb, date, date) from public, anon;
grant execute on function public.issue_invoice(uuid, jsonb, date, date) to authenticated;

-- ===== 20261226090000_push.sql =====
-- Notifications push (Web Push) : abonnements par appareil et journal des envois.
-- Relançable sans erreur.

-- Un abonnement = un appareil (iPhone, ordinateur…) d'un membre connecté.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text not null default '',
  -- ce que l'appareil veut recevoir
  quotes boolean not null default true,
  invoices boolean not null default true,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Chaque membre ne voit et ne gère que ses propres appareils.
drop policy if exists push_select on public.push_subscriptions;
create policy push_select on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid() and public.is_member());
drop policy if exists push_insert on public.push_subscriptions;
create policy push_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid() and public.is_member());
drop policy if exists push_update on public.push_subscriptions;
create policy push_update on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid() and public.is_member()) with check (user_id = auth.uid() and public.is_member());
drop policy if exists push_delete on public.push_subscriptions;
create policy push_delete on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

-- Enregistre l'abonnement de cet appareil pour l'utilisateur connecté.
-- Si l'appareil était abonné sous un autre compte (changement d'utilisateur), il passe au compte actuel.
create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_device text, p_quotes boolean, p_invoices boolean
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not public.is_member() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if coalesce(p_endpoint, '') !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Abonnement invalide' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device, quotes, invoices)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(p_device, ''), 120),
          coalesce(p_quotes, true), coalesce(p_invoices, true))
  on conflict (endpoint) do update set
    user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    device = excluded.device, quotes = excluded.quotes, invoices = excluded.invoices
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.save_push_subscription(text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text, boolean, boolean) to authenticated;

-- Journal : quand chaque devis / facture a été signalé pour la dernière fois,
-- pour ne pas renvoyer la même notification chaque matin.
-- Lu et écrit seulement par l'Edge Function « notify » (service_role) : aucune règle d'accès.
create table if not exists public.push_log (
  item_key text primary key,
  notified_at timestamptz not null default now()
);
alter table public.push_log enable row level security;

-- ===== 20261227090000_reopen_guard.sql =====
-- Rouvrir un devis (accepté, refusé ou annulé → en cours) est refusé tant qu'une facture émise
-- (non payée) de ce devis n'est pas annulée par un avoir. L'app émet l'avoir d'abord, après confirmation.
-- Une facture payée verrouille déjà tout le devis (20261224090000_quote_lock.sql).
-- Relançable sans erreur.

create or replace function public.guard_quote_reopen() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_number text;
begin
  if old.status in ('accepte', 'refuse', 'annule') and new.status in ('brouillon', 'envoye', 'relance') then
    select number into v_number from public.invoices
    where quote_id = new.id and kind = 'invoice' and status = 'issued'
    order by issue_date, number limit 1;
    if v_number is not null then
      raise exception 'Devis facturé : la facture % est émise. Annulez-la par un avoir avant de rouvrir le devis.', v_number
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists quotes_guard_reopen on public.quotes;
create trigger quotes_guard_reopen before update of status on public.quotes
  for each row execute function public.guard_quote_reopen();

-- ===== 20261228090000_requests.sql =====
-- Demandes de devis venues du formulaire du site (ginier-co.ch/devis.html).
-- Écrites seulement par l'Edge Function « demande » (service_role) ; lues et traitées dans l'app.
-- Relançable sans erreur.

create table if not exists public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- nouvelle → devis (un devis a été créé) ou sans_suite
  status text not null default 'nouvelle' check (status in ('nouvelle', 'devis', 'sans_suite')),
  name text not null default '',
  phone text not null default '',
  email text not null default '',
  desired_date text not null default '',
  -- tous les champs du formulaire, tels qu'envoyés (nom du champ → texte)
  data jsonb not null default '{}'::jsonb,
  quote_id uuid references public.quotes (id) on delete set null,
  -- empreinte de l'adresse IP (jamais l'adresse elle-même), pour limiter les envois répétés
  ip_hash text not null default '',
  source text not null default 'site'
);
create index if not exists quote_requests_created_idx on public.quote_requests (created_at desc);
create index if not exists quote_requests_status_idx on public.quote_requests (status);
create index if not exists quote_requests_quote_idx on public.quote_requests (quote_id);
create index if not exists quote_requests_ip_idx on public.quote_requests (ip_hash, created_at);

drop trigger if exists quote_requests_touch on public.quote_requests;
create trigger quote_requests_touch before update on public.quote_requests
  for each row execute function public.touch_updated_at();

alter table public.quote_requests enable row level security;
-- (Supabase donne par défaut tous les droits sur les nouvelles tables : on les restreint)
revoke all on public.quote_requests from anon, authenticated;
grant select, update, delete on public.quote_requests to authenticated;

-- Membres : lire et changer le statut ; patron : supprimer. Personne n'insère depuis l'app.
drop policy if exists quote_requests_select on public.quote_requests;
create policy quote_requests_select on public.quote_requests for select to authenticated
  using (public.is_member());
drop policy if exists quote_requests_update on public.quote_requests;
create policy quote_requests_update on public.quote_requests for update to authenticated
  using (public.is_member()) with check (public.is_member());
drop policy if exists quote_requests_delete on public.quote_requests;
create policy quote_requests_delete on public.quote_requests for delete to authenticated
  using (public.is_owner());

-- Le contenu de la demande reste celui envoyé par le client : seuls statut et devis lié changent.
create or replace function public.guard_quote_request_update() returns trigger
language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.name is distinct from old.name or new.phone is distinct from old.phone
       or new.email is distinct from old.email or new.desired_date is distinct from old.desired_date
       or new.data is distinct from old.data or new.ip_hash is distinct from old.ip_hash
       or new.source is distinct from old.source or new.created_at is distinct from old.created_at then
      raise exception 'Le contenu d''une demande ne se modifie pas' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists quote_requests_guard on public.quote_requests;
create trigger quote_requests_guard before update on public.quote_requests
  for each row execute function public.guard_quote_request_update();

-- Chaque appareil choisit s'il veut être prévenu des nouvelles demandes (ajout de colonne seulement).
alter table public.push_subscriptions add column if not exists requests boolean not null default true;

-- ===== 20261229090000_request_links.sql =====
-- Liens de formulaire envoyés à un client (bouche à oreille, appel…) : le client remplit le formulaire de demande
-- sans passer par le site. Un lien = une personne, utilisable une fois (durée : voir 20261231090000_request_links_48h.sql).
-- La demande remplie arrive dans quote_requests (source « lien ») par l'Edge Function « demande ».
-- Relançable sans erreur.

create table if not exists public.request_links (
  id uuid primary key default gen_random_uuid(),
  -- 64 caractères hexadécimaux aléatoires : impossible à deviner
  token text not null unique
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  -- pour qui (pré-remplit le formulaire, facultatif)
  name text not null default '',
  phone text not null default '',
  email text not null default '',
  expires_at timestamptz not null default now() + interval '30 days',
  used_at timestamptz,
  request_id uuid references public.quote_requests (id) on delete set null
);
create index if not exists request_links_created_idx on public.request_links (created_at desc);

alter table public.request_links enable row level security;
revoke all on public.request_links from anon, authenticated;
grant select, insert, delete on public.request_links to authenticated;

-- Membres : créer, voir et retirer les liens. L'utilisation (used_at, request_id) n'est écrite que par la fonction.
drop policy if exists request_links_select on public.request_links;
create policy request_links_select on public.request_links for select to authenticated
  using (public.is_member());
drop policy if exists request_links_insert on public.request_links;
create policy request_links_insert on public.request_links for insert to authenticated
  with check (public.is_member() and used_at is null and request_id is null
              and expires_at <= now() + interval '90 days');
drop policy if exists request_links_delete on public.request_links;
create policy request_links_delete on public.request_links for delete to authenticated
  using (public.is_member());

-- ===== 20261230090000_structured_address.sql =====
-- Adresses structurées : rue et numéro (colonnes *_address existantes), NPA, ville, pays.
-- Pour les adresses de départ et d'arrivée des devis, et l'adresse des clients.
-- Relançable sans erreur. Ajoute seulement des colonnes (aucune donnée modifiée ni supprimée).

alter table public.quotes add column if not exists origin_zip text not null default '';
alter table public.quotes add column if not exists origin_city text not null default '';
alter table public.quotes add column if not exists origin_country text not null default 'CH';
alter table public.quotes add column if not exists dest_zip text not null default '';
alter table public.quotes add column if not exists dest_city text not null default '';
alter table public.quotes add column if not exists dest_country text not null default 'CH';

alter table public.clients add column if not exists zip text not null default '';
alter table public.clients add column if not exists city text not null default '';
alter table public.clients add column if not exists country text not null default 'CH';

-- save_quote : enregistre aussi NPA, ville et pays (le reste est inchangé)
create or replace function public.save_quote(p jsonb) returns public.quotes
language plpgsql security invoker set search_path = public as $$
declare
  q public.quotes;
  lines jsonb := coalesce(p->'lines', '[]'::jsonb);
begin
  update public.quotes set
    client_id = nullif(p->>'client_id', '')::uuid,
    status = p->>'status',
    origin_address = coalesce(p->>'origin_address', ''),
    origin_floor = coalesce(p->>'origin_floor', ''),
    origin_elevator = coalesce((p->>'origin_elevator')::boolean, false),
    dest_address = coalesce(p->>'dest_address', ''),
    dest_floor = coalesce(p->>'dest_floor', ''),
    dest_elevator = coalesce((p->>'dest_elevator')::boolean, false),
    -- NPA, ville, pays (absents du message = inchangés : anciennes versions de l'app)
    origin_zip = case when p ? 'origin_zip' then coalesce(p->>'origin_zip', '') else origin_zip end,
    origin_city = case when p ? 'origin_city' then coalesce(p->>'origin_city', '') else origin_city end,
    origin_country = case when p ? 'origin_country' then coalesce(nullif(p->>'origin_country', ''), 'CH') else origin_country end,
    dest_zip = case when p ? 'dest_zip' then coalesce(p->>'dest_zip', '') else dest_zip end,
    dest_city = case when p ? 'dest_city' then coalesce(p->>'dest_city', '') else dest_city end,
    dest_country = case when p ? 'dest_country' then coalesce(nullif(p->>'dest_country', ''), 'CH') else dest_country end,
    move_date = nullif(p->>'move_date', '')::date,
    volume = coalesce(p->>'volume', ''),
    notes = coalesce(p->>'notes', ''),
    discount = coalesce((p->>'discount')::numeric, 0),
    vat_rate = nullif(p->>'vat_rate', '')::numeric,
    total_ht = coalesce((p->>'total_ht')::numeric, 0),
    total_vat = coalesce((p->>'total_vat')::numeric, 0),
    total = coalesce((p->>'total')::numeric, 0),
    valid_until = nullif(p->>'valid_until', '')::date,
    sent_at = nullif(p->>'sent_at', '')::timestamptz,
    accepted_at = nullif(p->>'accepted_at', '')::timestamptz,
    refused_at = nullif(p->>'refused_at', '')::timestamptz,
    cancelled_at = nullif(p->>'cancelled_at', '')::timestamptz,
    no_reminder = coalesce((p->>'no_reminder')::boolean, no_reminder),
    auto_reminder = coalesce((p->>'auto_reminder')::boolean, auto_reminder),
    -- heure du rendez-vous (facultative) ; absente du message = inchangée (anciennes versions de l'app)
    move_time = case when p ? 'move_time' then nullif(p->>'move_time', '')::time else move_time end,
    move_end_time = case when p ? 'move_end_time' then nullif(p->>'move_end_time', '')::time else move_end_time end
  where id = (p->>'id')::uuid
  returning * into q;

  if not found then
    raise exception 'Devis introuvable' using errcode = 'P0002';
  end if;

  delete from public.quote_lines ql
  where ql.quote_id = q.id
    and ql.id not in (select (l->>'id')::uuid from jsonb_array_elements(lines) l where l ? 'id');

  insert into public.quote_lines (id, quote_id, position, description, quantity, unit, unit_price)
  select
    coalesce(nullif(l->>'id', '')::uuid, gen_random_uuid()),
    q.id,
    (ord - 1)::int,
    coalesce(l->>'description', ''),
    coalesce((l->>'quantity')::numeric, 0),
    coalesce(l->>'unit', ''),
    coalesce((l->>'unit_price')::numeric, 0)
  from jsonb_array_elements(lines) with ordinality as t(l, ord)
  on conflict (id) do update set
    position = excluded.position,
    description = excluded.description,
    quantity = excluded.quantity,
    unit = excluded.unit,
    unit_price = excluded.unit_price
  where public.quote_lines.quote_id = q.id;

  return q;
end $$;

revoke execute on function public.save_quote(jsonb) from public, anon;
grant execute on function public.save_quote(jsonb) to authenticated;

-- ===== 20261231090000_request_links_48h.sql =====
-- Liens de formulaire : valables 48 heures (au lieu de 30 jours), toujours pour une seule demande.
-- Usage unique : la fonction « demande » marque le lien utilisé (used_at) avant d'enregistrer la demande ;
-- un lien utilisé ou expiré est refusé. Les membres ne peuvent pas modifier un lien (pas de droit update).
-- Relançable sans erreur. Ne modifie pas les liens déjà créés.

alter table public.request_links alter column expires_at set default now() + interval '48 hours';

drop policy if exists request_links_insert on public.request_links;
create policy request_links_insert on public.request_links for insert to authenticated
  with check (public.is_member() and used_at is null and request_id is null
              and expires_at <= now() + interval '48 hours');

-- ===== 20261231100000_request_quote_delete.sql =====
-- Devis supprimé (brouillon) : la demande du client liée repasse « Nouvelle » (à traiter), sans devis.
-- Avant la suppression, pour retrouver la demande par quote_id (la clé étrangère le remet ensuite à null).
-- Relançable sans erreur. Ne modifie aucune donnée existante.

create or replace function public.reopen_request_on_quote_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.quote_requests
     set status = 'nouvelle', quote_id = null
   where quote_id = old.id and status = 'devis';
  return old;
end $$;
revoke execute on function public.reopen_request_on_quote_delete() from public, anon, authenticated;

drop trigger if exists quotes_reopen_request on public.quotes;
create trigger quotes_reopen_request before delete on public.quotes
  for each row execute function public.reopen_request_on_quote_delete();

-- ===== 20270101090000_invoice_payment_method.sql =====
-- Moyen de paiement d'une facture payée (virement, cash, TWINT, carte, autre).
-- Ajoute une colonne facultative (aucune donnée modifiée) ; relançable sans erreur.

alter table public.invoices add column if not exists payment_method text;

alter table public.invoices drop constraint if exists invoices_payment_method;
alter table public.invoices add constraint invoices_payment_method
  check (payment_method is null or payment_method in ('virement', 'cash', 'twint', 'carte', 'autre'));

-- set_invoice_paid prend le moyen de paiement (facultatif) ; l'ancienne version à 2 paramètres est remplacée.
drop function if exists public.set_invoice_paid(uuid, date);

create or replace function public.set_invoice_paid(p_id uuid, p_paid_at date, p_method text default null)
returns public.invoices
language plpgsql security invoker set search_path = public as $$
declare
  inv public.invoices;
  label text := case p_method
    when 'virement' then 'virement' when 'cash' then 'cash' when 'twint' then 'TWINT'
    when 'carte' then 'carte' when 'autre' then 'autre moyen' else null end;
begin
  update public.invoices set
    status = case when p_paid_at is null then 'issued' else 'paid' end,
    paid_at = p_paid_at,
    payment_method = case when p_paid_at is null then null else p_method end
  where id = p_id
  returning * into inv;
  if not found then
    raise exception 'Facture introuvable' using errcode = 'P0002';
  end if;
  insert into public.invoice_events (invoice_id, type, message)
  values (inv.id, case when p_paid_at is null then 'unpaid' else 'paid' end,
          to_char(p_paid_at, 'DD.MM.YYYY') || coalesce(' · ' || label, ''));
  return inv;
end $$;

revoke execute on function public.set_invoice_paid(uuid, date, text) from public, anon;
grant execute on function public.set_invoice_paid(uuid, date, text) to authenticated;

-- l'API (PostgREST) relit tout de suite les fonctions : la nouvelle version est utilisable sans attendre
notify pgrst, 'reload schema';

-- ===== 20270102090000_invoice_payment_required.sql =====
-- Moyen de paiement obligatoire et définitif :
-- - une facture ne passe « payée » qu'avec un moyen de paiement ;
-- - une fois payée, ni son moyen ni sa date ne se modifient (seul « Annuler le paiement » reste possible).
-- Aucune donnée modifiée. La contrainte est « not valid » : vérifiée pour toute facture écrite à partir de maintenant,
-- sans bloquer sur une ancienne facture payée sans moyen. Relançable sans erreur.

alter table public.invoices drop constraint if exists invoices_paid_method;
alter table public.invoices add constraint invoices_paid_method
  check (status <> 'paid' or payment_method is not null) not valid;

-- paiement figé : moyen (une fois indiqué) et date d'une facture payée
create or replace function public.guard_invoice_payment() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status = 'paid' and new.status = 'paid' and (
       (old.payment_method is not null and new.payment_method is distinct from old.payment_method)
       or new.paid_at is distinct from old.paid_at) then
    raise exception 'Facture déjà payée : le paiement ne se modifie plus (annulez le paiement pour le refaire).' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists invoices_payment_locked on public.invoices;
create trigger invoices_payment_locked before update on public.invoices
  for each row execute function public.guard_invoice_payment();

create or replace function public.set_invoice_paid(p_id uuid, p_paid_at date, p_method text default null)
returns public.invoices
language plpgsql security invoker set search_path = public as $$
declare
  inv public.invoices;
  label text := case p_method
    when 'virement' then 'virement' when 'cash' then 'cash' when 'twint' then 'TWINT'
    when 'carte' then 'carte' when 'autre' then 'autre moyen' else null end;
begin
  if p_paid_at is not null and p_method is null then
    raise exception 'Indiquez le moyen de paiement.' using errcode = '23514';
  end if;
  if p_paid_at is not null and exists (select 1 from public.invoices where id = p_id and status = 'paid') then
    raise exception 'Facture déjà payée : le paiement ne se modifie plus (annulez le paiement pour le refaire).' using errcode = '42501';
  end if;
  update public.invoices set
    status = case when p_paid_at is null then 'issued' else 'paid' end,
    paid_at = p_paid_at,
    payment_method = case when p_paid_at is null then null else p_method end
  where id = p_id
  returning * into inv;
  if not found then
    raise exception 'Facture introuvable' using errcode = 'P0002';
  end if;
  insert into public.invoice_events (invoice_id, type, message)
  values (inv.id, case when p_paid_at is null then 'unpaid' else 'paid' end,
          to_char(p_paid_at, 'DD.MM.YYYY') || coalesce(' · ' || label, ''));
  return inv;
end $$;

revoke execute on function public.set_invoice_paid(uuid, date, text) from public, anon;
grant execute on function public.set_invoice_paid(uuid, date, text) to authenticated;

notify pgrst, 'reload schema';

-- ===== 20270103090000_quote_delete_cancelled.sql =====
-- Suppression d'un devis : un brouillon jamais envoyé (comme avant) ou un devis annulé.
-- Un devis qui a une facture (même annulée par un avoir) reste refusé par la clé étrangère invoices.quote_id
-- (on delete restrict) : les factures se gardent 10 ans avec leur devis.
-- Remplace la règle d'accès quotes_delete_draft ; ne modifie aucune donnée. Relançable sans erreur.

drop policy if exists quotes_delete_draft on public.quotes;
drop policy if exists quotes_delete on public.quotes;
create policy quotes_delete on public.quotes for delete to authenticated
  using (public.is_member() and ((status = 'brouillon' and sent_at is null) or status = 'annule'));

-- ===== 20270104090000_work_entries_no_duplicate.sql =====
-- Heures : une seule saisie par personne, par devis et par jour (un déménagement sur deux jours garde une saisie par jour).
-- Trigger plutôt qu'index unique : les doublons déjà saisis restent (aucune donnée modifiée ni supprimée) ;
-- seules les nouvelles saisies et les modifications sont contrôlées. Sans devis lié : pas de contrôle. Relançable.

create or replace function public.guard_work_entry_duplicate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.quote_id is null then
    return new;
  end if;
  -- deux enregistrements simultanés pour la même personne, le même devis et le même jour : l'un attend l'autre
  perform pg_advisory_xact_lock(hashtext('work:' || new.employee_id || ':' || new.quote_id || ':' || new.work_date));
  if exists (
    select 1 from public.work_entries w
     where w.employee_id = new.employee_id and w.quote_id = new.quote_id and w.work_date = new.work_date and w.id <> new.id
  ) then
    raise exception 'Heures déjà saisies pour % sur ce devis ce jour-là : modifiez la saisie existante au lieu d’en ajouter une.',
      coalesce(nullif(new.employee_name, ''), 'cette personne') using errcode = '23505';
  end if;
  return new;
end $$;
revoke execute on function public.guard_work_entry_duplicate() from public, anon, authenticated;

drop trigger if exists work_entries_no_duplicate on public.work_entries;
create trigger work_entries_no_duplicate before insert or update of employee_id, quote_id, work_date on public.work_entries
  for each row execute function public.guard_work_entry_duplicate();

-- ===== 20270105090000_employee_documents.sql =====
-- Employés : documents (contrat, assurance, fiche de salaire, autre) dans le stockage privé « employee-docs ».
-- Réservés au patron : ni les autres membres ni les visiteurs ne les voient. Nouvelle table, aucune donnée modifiée. Relançable.

create table if not exists public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  -- identifiant de l'employé dans Réglages (liste de l'équipe)
  employee_id text not null,
  kind text not null default 'autre' check (kind in ('contrat', 'assurance', 'salaire', 'autre')),
  title text not null default '',
  -- date du document (ex. mois de la fiche de salaire), facultative
  doc_date date,
  file_path text not null unique,
  file_name text not null default '',
  mime_type text not null default '',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists employee_documents_employee_idx on public.employee_documents (employee_id, created_at desc);

alter table public.employee_documents enable row level security;

drop policy if exists employee_documents_select on public.employee_documents;
create policy employee_documents_select on public.employee_documents for select to authenticated using (public.is_owner());
drop policy if exists employee_documents_insert on public.employee_documents;
create policy employee_documents_insert on public.employee_documents for insert to authenticated
  with check (public.is_owner() and created_by = auth.uid());
drop policy if exists employee_documents_update on public.employee_documents;
create policy employee_documents_update on public.employee_documents for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists employee_documents_delete on public.employee_documents;
create policy employee_documents_delete on public.employee_documents for delete to authenticated using (public.is_owner());

revoke all on public.employee_documents from anon;
grant select, insert, update, delete on public.employee_documents to authenticated;

-- Stockage privé (lecture par lien signé de courte durée) : PDF et images, 15 Mo au plus
insert into storage.buckets (id, name, public)
values ('employee-docs', 'employee-docs', false)
on conflict (id) do nothing;
update storage.buckets
   set public = false,
       file_size_limit = 15728640,
       allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp']
 where id = 'employee-docs';

drop policy if exists employee_docs_select on storage.objects;
create policy employee_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'employee-docs' and public.is_owner());
drop policy if exists employee_docs_insert on storage.objects;
create policy employee_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'employee-docs' and public.is_owner());
drop policy if exists employee_docs_delete on storage.objects;
create policy employee_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'employee-docs' and public.is_owner());

notify pgrst, 'reload schema';

-- ===== 20270106090000_request_photos.sql =====
-- Demandes : photos jointes par le client dans le formulaire envoyé par lien (facultatives, 8 au plus).
-- Les photos sont envoyées par la fonction « demande » (clé de service) dans le stockage privé « request-photos »,
-- rangées par lien : <id du lien>/<uuid>.jpg. Les membres les voient (lien signé) ; le patron les supprime avec la demande.
-- Nouvelle colonne avec une valeur par défaut, aucune donnée modifiée. Relançable.

alter table public.quote_requests add column if not exists photos text[] not null default '{}';
alter table public.quote_requests drop constraint if exists quote_requests_photos_max;
alter table public.quote_requests add constraint quote_requests_photos_max check (cardinality(photos) <= 12);

insert into storage.buckets (id, name, public)
values ('request-photos', 'request-photos', false)
on conflict (id) do nothing;
update storage.buckets
   set public = false,
       file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg']
 where id = 'request-photos';

-- lecture par les membres, suppression par le patron (comme la demande) ;
-- aucun envoi depuis l'app : seule la fonction (clé de service) envoie
drop policy if exists request_photos_select on storage.objects;
create policy request_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'request-photos' and public.is_member());
drop policy if exists request_photos_delete on storage.objects;
create policy request_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'request-photos' and public.is_owner());

notify pgrst, 'reload schema';

-- ===== 20270107090000_quote_inventory.sql =====
-- Inventaire des objets d'un devis (facultatif) : liste JSON d'objets
-- { id, name, quantity, length, width, height, description, fragile, dismantle } (dimensions en cm, texte libre).
-- Additif : une colonne (vide pour les devis existants) et save_quote qui l'enregistre. Aucune donnée modifiée. Relançable.

alter table public.quotes add column if not exists inventory jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'quotes_inventory_array') then
    alter table public.quotes add constraint quotes_inventory_array check (jsonb_typeof(inventory) = 'array');
  end if;
end $$;

-- save_quote : enregistre aussi l'inventaire (le reste est inchangé)
create or replace function public.save_quote(p jsonb) returns public.quotes
language plpgsql security invoker set search_path = public as $$
declare
  q public.quotes;
  lines jsonb := coalesce(p->'lines', '[]'::jsonb);
begin
  update public.quotes set
    client_id = nullif(p->>'client_id', '')::uuid,
    status = p->>'status',
    origin_address = coalesce(p->>'origin_address', ''),
    origin_floor = coalesce(p->>'origin_floor', ''),
    origin_elevator = coalesce((p->>'origin_elevator')::boolean, false),
    dest_address = coalesce(p->>'dest_address', ''),
    dest_floor = coalesce(p->>'dest_floor', ''),
    dest_elevator = coalesce((p->>'dest_elevator')::boolean, false),
    -- NPA, ville, pays (absents du message = inchangés : anciennes versions de l'app)
    origin_zip = case when p ? 'origin_zip' then coalesce(p->>'origin_zip', '') else origin_zip end,
    origin_city = case when p ? 'origin_city' then coalesce(p->>'origin_city', '') else origin_city end,
    origin_country = case when p ? 'origin_country' then coalesce(nullif(p->>'origin_country', ''), 'CH') else origin_country end,
    dest_zip = case when p ? 'dest_zip' then coalesce(p->>'dest_zip', '') else dest_zip end,
    dest_city = case when p ? 'dest_city' then coalesce(p->>'dest_city', '') else dest_city end,
    dest_country = case when p ? 'dest_country' then coalesce(nullif(p->>'dest_country', ''), 'CH') else dest_country end,
    move_date = nullif(p->>'move_date', '')::date,
    volume = coalesce(p->>'volume', ''),
    notes = coalesce(p->>'notes', ''),
    discount = coalesce((p->>'discount')::numeric, 0),
    vat_rate = nullif(p->>'vat_rate', '')::numeric,
    total_ht = coalesce((p->>'total_ht')::numeric, 0),
    total_vat = coalesce((p->>'total_vat')::numeric, 0),
    total = coalesce((p->>'total')::numeric, 0),
    valid_until = nullif(p->>'valid_until', '')::date,
    sent_at = nullif(p->>'sent_at', '')::timestamptz,
    accepted_at = nullif(p->>'accepted_at', '')::timestamptz,
    refused_at = nullif(p->>'refused_at', '')::timestamptz,
    cancelled_at = nullif(p->>'cancelled_at', '')::timestamptz,
    no_reminder = coalesce((p->>'no_reminder')::boolean, no_reminder),
    auto_reminder = coalesce((p->>'auto_reminder')::boolean, auto_reminder),
    -- heure du rendez-vous (facultative) ; absente du message = inchangée (anciennes versions de l'app)
    move_time = case when p ? 'move_time' then nullif(p->>'move_time', '')::time else move_time end,
    move_end_time = case when p ? 'move_end_time' then nullif(p->>'move_end_time', '')::time else move_end_time end,
    -- inventaire des objets (absent du message = inchangé : anciennes versions de l'app)
    inventory = case when jsonb_typeof(p->'inventory') = 'array' then p->'inventory' else inventory end
  where id = (p->>'id')::uuid
  returning * into q;

  if not found then
    raise exception 'Devis introuvable' using errcode = 'P0002';
  end if;

  delete from public.quote_lines ql
  where ql.quote_id = q.id
    and ql.id not in (select (l->>'id')::uuid from jsonb_array_elements(lines) l where l ? 'id');

  insert into public.quote_lines (id, quote_id, position, description, quantity, unit, unit_price)
  select
    coalesce(nullif(l->>'id', '')::uuid, gen_random_uuid()),
    q.id,
    (ord - 1)::int,
    coalesce(l->>'description', ''),
    coalesce((l->>'quantity')::numeric, 0),
    coalesce(l->>'unit', ''),
    coalesce((l->>'unit_price')::numeric, 0)
  from jsonb_array_elements(lines) with ordinality as t(l, ord)
  on conflict (id) do update set
    position = excluded.position,
    description = excluded.description,
    quantity = excluded.quantity,
    unit = excluded.unit,
    unit_price = excluded.unit_price
  where public.quote_lines.quote_id = q.id;

  return q;
end $$;

revoke execute on function public.save_quote(jsonb) from public, anon;
grant execute on function public.save_quote(jsonb) to authenticated;
