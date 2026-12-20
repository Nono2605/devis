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
