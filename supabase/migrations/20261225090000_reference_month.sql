-- Référence de paiement lisible : mois et année d'émission, puis numéro de la facture.
-- F-2026-0002 émise en décembre 2026 → RFcc 1226 0002 (cc = 2 chiffres de contrôle ISO 11649, obligatoires).
-- Avec un QR-IBAN : même suite de chiffres dans la référence QR (27 chiffres).
-- Les factures déjà émises gardent leur référence (elle est imprimée sur le bulletin QR et ne change jamais).
-- Additif : nouvelle fonction à 3 paramètres (l'ancienne à 2 paramètres reste), issue_invoice la prend.
-- Même calcul que src/lib/invoices.ts (referenceDigits, invoiceReference). Relançable.

create or replace function public.invoice_reference(p_number text, p_iban text, p_issue_date date) returns text
language plpgsql immutable set search_path = public as $$
declare
  m text[] := regexp_match(coalesce(p_number, ''), '^[A-Z]-(\d{4})-(\d+)$');
begin
  if m is null or p_issue_date is null then
    return public.invoice_reference(p_number, p_iban);
  end if;
  -- mois (2 chiffres) + année du numéro (2 chiffres) + séquence
  return public.invoice_reference(to_char(p_issue_date, 'MM') || right(m[1], 2) || m[2], p_iban);
end $$;

revoke execute on function public.invoice_reference(text, text, date) from public, anon;
grant execute on function public.invoice_reference(text, text, date) to authenticated;

create or replace function public.issue_invoice(
  p_id uuid, p_snapshot jsonb, p_issue_date date, p_due_date date
) returns public.invoices
language plpgsql security invoker set search_path = public as $$
declare
  inv public.invoices;
  credited public.invoices;
  num text;
begin
  select * into inv from public.invoices where id = p_id for update;
  if not found then
    raise exception 'Facture introuvable' using errcode = 'P0002';
  end if;
  if inv.status <> 'draft' then
    raise exception 'Cette facture est déjà émise.' using errcode = '42501';
  end if;
  if inv.kind = 'credit_note' then
    select * into credited from public.invoices where id = inv.credit_note_for for update;
    if not found or credited.status not in ('issued', 'paid') then
      raise exception 'L''avoir doit porter sur une facture émise.' using errcode = '42501';
    end if;
  end if;

  num := public.next_number(inv.kind);
  perform set_config('app.invoice_rpc', 'on', true);

  update public.invoices set
    status = 'issued',
    number = num,
    issue_date = coalesce(p_issue_date, (now() at time zone 'Europe/Zurich')::date),
    due_date = case when inv.kind = 'invoice' then p_due_date end,
    snapshot = coalesce(p_snapshot, inv.snapshot),
    total = coalesce((p_snapshot -> 'totals' ->> 'total')::numeric, inv.total),
    qr_reference = case when inv.kind = 'invoice'
                        then public.invoice_reference(num, p_snapshot -> 'bank' ->> 'iban',
                                                         coalesce(p_issue_date, (now() at time zone 'Europe/Zurich')::date)) end
  where id = p_id
  returning * into inv;

  insert into public.invoice_events (invoice_id, type, message) values (inv.id, 'issued', num);

  if inv.kind = 'invoice' and inv.quote_id is not null then
    insert into public.quote_events (quote_id, type, message) values (inv.quote_id, 'invoiced', 'Facture ' || num);
  end if;

  if inv.kind = 'credit_note' then
    update public.invoices set status = 'cancelled', paid_at = null where id = credited.id;
    insert into public.invoice_events (invoice_id, type, message, meta)
    values (credited.id, 'cancelled', 'Avoir ' || num, jsonb_build_object('credit_note', inv.id));
  end if;

  perform set_config('app.invoice_rpc', 'off', true);
  return inv;
end $$;

revoke execute on function public.issue_invoice(uuid, jsonb, date, date) from public, anon;
grant execute on function public.issue_invoice(uuid, jsonb, date, date) to authenticated;
