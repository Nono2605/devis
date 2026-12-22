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
