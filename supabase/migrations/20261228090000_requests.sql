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
