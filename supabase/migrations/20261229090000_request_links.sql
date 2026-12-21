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
