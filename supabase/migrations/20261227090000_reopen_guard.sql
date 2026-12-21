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
