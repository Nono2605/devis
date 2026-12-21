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
