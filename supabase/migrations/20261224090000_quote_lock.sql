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
