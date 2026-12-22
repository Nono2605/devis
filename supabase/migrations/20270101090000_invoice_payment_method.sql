-- Moyen de paiement d'une facture payée (virement, cash, TWINT, carte, autre).
-- Ajoute une colonne facultative (aucune donnée modifiée) ; relançable sans erreur.

alter table public.invoices add column if not exists payment_method text;

alter table public.invoices drop constraint if exists invoices_payment_method;
alter table public.invoices add constraint invoices_payment_method
  check (payment_method is null or payment_method in ('virement', 'cash', 'twint', 'carte', 'autre'));

-- set_invoice_paid prend le moyen de paiement (facultatif) ; l'ancienne version à 2 paramètres est remplacée.
drop function if exists public.set_invoice_paid(uuid, date);

create or replace function public.set_invoice_paid(p_id uuid, p_paid_at date, p_method text default null)
returns public.invoices
language plpgsql security invoker set search_path = public as $$
declare
  inv public.invoices;
  label text := case p_method
    when 'virement' then 'virement' when 'cash' then 'cash' when 'twint' then 'TWINT'
    when 'carte' then 'carte' when 'autre' then 'autre moyen' else null end;
begin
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

-- l'API (PostgREST) relit tout de suite les fonctions : la nouvelle version est utilisable sans attendre
notify pgrst, 'reload schema';
