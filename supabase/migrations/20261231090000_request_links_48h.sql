-- Liens de formulaire : valables 48 heures (au lieu de 30 jours), toujours pour une seule demande.
-- Usage unique : la fonction « demande » marque le lien utilisé (used_at) avant d'enregistrer la demande ;
-- un lien utilisé ou expiré est refusé. Les membres ne peuvent pas modifier un lien (pas de droit update).
-- Relançable sans erreur. Ne modifie pas les liens déjà créés.

alter table public.request_links alter column expires_at set default now() + interval '48 hours';

drop policy if exists request_links_insert on public.request_links;
create policy request_links_insert on public.request_links for insert to authenticated
  with check (public.is_member() and used_at is null and request_id is null
              and expires_at <= now() + interval '48 hours');
