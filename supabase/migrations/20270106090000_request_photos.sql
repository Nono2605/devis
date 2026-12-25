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
