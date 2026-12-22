-- Suppression d'un devis : un brouillon jamais envoyé (comme avant) ou un devis annulé.
-- Un devis qui a une facture (même annulée par un avoir) reste refusé par la clé étrangère invoices.quote_id
-- (on delete restrict) : les factures se gardent 10 ans avec leur devis.
-- Remplace la règle d'accès quotes_delete_draft ; ne modifie aucune donnée. Relançable sans erreur.

drop policy if exists quotes_delete_draft on public.quotes;
drop policy if exists quotes_delete on public.quotes;
create policy quotes_delete on public.quotes for delete to authenticated
  using (public.is_member() and ((status = 'brouillon' and sent_at is null) or status = 'annule'));
