-- Phase 3 : factures et avoirs avec QR-facture suisse. Relançable sans erreur.
--
-- Une facture (ou un avoir) commence en brouillon (status = 'draft', sans numéro), modifiable.
-- issue_invoice() lui donne son numéro (F-AAAA-NNNN, avoir A-AAAA-NNNN), fige le snapshot
-- et calcule la référence de paiement. Ensuite, la base refuse toute modification du contenu :
-- seuls « payée / non payée » et l'annulation par un avoir restent possibles.
-- Une facture émise ne se supprime jamais (conservation 10 ans).

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'invoice' check (kind in ('invoice', 'credit_note')),
  number text unique,
  quote_id uuid references public.quotes (id) on delete restrict,
  client_id uuid references public.clients (id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'issued', 'paid', 'cancelled')),
  issue_date date,
  due_date date,
  paid_at date,
  -- copie figée à l'émission : entreprise, banque, client, lignes, totaux, TVA, textes
  snapshot jsonb not null default '{}'::jsonb,
  total numeric(10, 2) not null default 0,
  qr_reference text,
  credit_note_for uuid references public.invoices (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  constraint invoices_number_when_issued check ((status = 'draft') = (number is null)),
  constraint invoices_paid_at check ((status = 'paid') = (paid_at is not null)),
  constraint invoices_credit_note check ((kind = 'credit_note') = (credit_note_for is not null))
);

create index if not exists invoices_status_idx on public.invoices (status);
create index if not exists invoices_client_idx on public.invoices (client_id);
create index if not exists invoices_quote_idx on public.invoices (quote_id);
create index if not exists invoices_issue_date_idx on public.invoices (issue_date);

create table if not exists public.invoice_events (
  id bigserial primary key,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  type text not null check (type in (
    'created', 'issued', 'sent', 'payment_reminder', 'paid', 'unpaid', 'cancelled', 'note'
  )),
  channel text check (channel in ('whatsapp', 'email', 'share', 'phone')),
  message text,
  meta jsonb,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists invoice_events_invoice_idx on public.invoice_events (invoice_id, created_at);

drop trigger if exists invoices_touch on public.invoices;
create trigger invoices_touch before update on public.invoices
  for each row execute function public.touch_updated_at();

-- Numérotation : ajoute le compteur des avoirs (A-AAAA-NNNN).
create or replace function public.next_number(p_key text) returns text
language plpgsql security definer set search_path = public as $$
declare
  y int := extract(year from (now() at time zone 'Europe/Zurich'))::int;
  v int;
  width int;
  prefix text;
begin
  if not public.is_member() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  case p_key
    when 'quote' then prefix := 'D'; width := 3;
    when 'invoice' then prefix := 'F'; width := 4;
    when 'credit_note' then prefix := 'A'; width := 4;
    else raise exception 'Compteur inconnu : %', p_key;
  end case;

  insert into public.counters as c (key, year, value) values (p_key, y, 1)
  on conflict (key) do update
    set value = case when c.year = excluded.year then c.value + 1 else 1 end,
        year = excluded.year
  returning value into v;

  return format('%s-%s-%s', prefix, y, lpad(v::text, greatest(width, length(v::text)), '0'));
end $$;

-- Référence de paiement à partir du numéro (chiffres : année + séquence, ex. 20260001).
--  - QR-IBAN (IID 30000–31999) : référence QR (QRR), 26 chiffres + chiffre de contrôle modulo 10 récursif.
--  - IBAN ordinaire : référence créancier ISO 11649 (SCOR) « RFxx… ».
--  - Sans IBAN : pas de référence.
-- Même calcul que src/lib/invoices.ts (invoiceReference).
create or replace function public.invoice_reference(p_number text, p_iban text) returns text
language plpgsql immutable set search_path = public as $$
declare
  digits text := regexp_replace(coalesce(p_number, ''), '\D', '', 'g');
  iban text := upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g'));
  tbl int[] := array[0, 9, 4, 6, 8, 2, 7, 1, 3, 5];
  body text;
  carry int := 0;
  i int;
begin
  if digits = '' or iban = '' then
    return null;
  end if;
  if iban ~ '^(CH|LI)\d{2}3[01]\d{3}' then
    body := lpad(digits, 26, '0');
    for i in 1..26 loop
      carry := tbl[((carry + substr(body, i, 1)::int) % 10) + 1];
    end loop;
    return body || ((10 - carry) % 10)::text;
  end if;
  -- ISO 11649 : RF = 27 15, contrôle = 98 - (corps || 2715 00) mod 97
  return 'RF' || lpad((98 - mod((digits || '271500')::numeric, 97))::int::text, 2, '0') || digits;
end $$;

-- Garde-fou : une facture émise ne se modifie plus.
create or replace function public.guard_invoice() returns trigger
language plpgsql set search_path = public as $$
declare
  rpc boolean := coalesce(current_setting('app.invoice_rpc', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Une facture émise ne peut pas être supprimée.' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.number is not null or new.qr_reference is not null then
      raise exception 'Une facture est créée en brouillon.' using errcode = '42501';
    end if;
    return new;
  end if;

  -- UPDATE
  if old.kind <> new.kind or old.credit_note_for is distinct from new.credit_note_for
     or old.created_at <> new.created_at or old.created_by is distinct from new.created_by then
    raise exception 'Champ non modifiable.' using errcode = '42501';
  end if;

  if old.status = 'draft' then
    if new.status = 'draft' then
      if new.number is not null or new.qr_reference is not null then
        raise exception 'Numéro attribué uniquement à l''émission.' using errcode = '42501';
      end if;
      return new;
    end if;
    if new.status = 'issued' and rpc then
      return new;
    end if;
    raise exception 'Émission uniquement via issue_invoice().' using errcode = '42501';
  end if;

  if old.status = 'cancelled' then
    raise exception 'Facture annulée : plus aucune modification possible.' using errcode = '42501';
  end if;

  if old.number is distinct from new.number or old.quote_id is distinct from new.quote_id
     or old.client_id is distinct from new.client_id or old.issue_date is distinct from new.issue_date
     or old.due_date is distinct from new.due_date or old.snapshot is distinct from new.snapshot
     or old.total is distinct from new.total or old.qr_reference is distinct from new.qr_reference then
    raise exception 'Facture émise : modification interdite. Corrigez-la par un avoir.' using errcode = '42501';
  end if;

  if new.status = old.status then
    return new; -- par ex. correction de la date de paiement
  end if;
  if new.status = 'cancelled' and rpc then
    return new; -- annulation par l'émission d'un avoir
  end if;
  if old.kind = 'invoice' and ((old.status = 'issued' and new.status = 'paid')
                               or (old.status = 'paid' and new.status = 'issued')) then
    return new;
  end if;
  raise exception 'Changement de statut interdit (% → %).', old.status, new.status using errcode = '42501';
end $$;

drop trigger if exists invoices_guard on public.invoices;
create trigger invoices_guard before insert or update or delete on public.invoices
  for each row execute function public.guard_invoice();

-- Émet une facture ou un avoir : numéro, snapshot figé, référence, événements. Une transaction.
-- security invoker : la RLS s'applique.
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
                        then public.invoice_reference(num, p_snapshot -> 'bank' ->> 'iban') end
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

-- Marque une facture payée (date) ou non payée (null), avec l'événement.
create or replace function public.set_invoice_paid(p_id uuid, p_paid_at date) returns public.invoices
language plpgsql security invoker set search_path = public as $$
declare
  inv public.invoices;
begin
  update public.invoices set
    status = case when p_paid_at is null then 'issued' else 'paid' end,
    paid_at = p_paid_at
  where id = p_id
  returning * into inv;
  if not found then
    raise exception 'Facture introuvable' using errcode = 'P0002';
  end if;
  insert into public.invoice_events (invoice_id, type, message)
  values (inv.id, case when p_paid_at is null then 'unpaid' else 'paid' end, to_char(p_paid_at, 'DD.MM.YYYY'));
  return inv;
end $$;

-- invoices_paid_at exige paid_at null pour une facture annulée par un avoir
-- (l'annulation remet paid_at à null, voir issue_invoice).

-- RLS
alter table public.invoices enable row level security;
alter table public.invoice_events enable row level security;

drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to authenticated using (public.is_member());
drop policy if exists invoices_insert on public.invoices;
create policy invoices_insert on public.invoices for insert to authenticated with check (public.is_member());
drop policy if exists invoices_update on public.invoices;
create policy invoices_update on public.invoices for update to authenticated
  using (public.is_member()) with check (public.is_member());
drop policy if exists invoices_delete_draft on public.invoices;
create policy invoices_delete_draft on public.invoices for delete to authenticated
  using (public.is_member() and status = 'draft');

drop policy if exists invoice_events_select on public.invoice_events;
create policy invoice_events_select on public.invoice_events for select to authenticated using (public.is_member());
drop policy if exists invoice_events_insert on public.invoice_events;
create policy invoice_events_insert on public.invoice_events for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());

revoke all on public.invoices, public.invoice_events from anon;
revoke all on sequence public.invoice_events_id_seq from anon;
grant select, insert, update, delete on public.invoices to authenticated;
grant select, insert on public.invoice_events to authenticated;
grant usage on sequence public.invoice_events_id_seq to authenticated;

revoke execute on function public.issue_invoice(uuid, jsonb, date, date) from public, anon;
revoke execute on function public.set_invoice_paid(uuid, date) from public, anon;
revoke execute on function public.invoice_reference(text, text) from public, anon;
grant execute on function public.issue_invoice(uuid, jsonb, date, date) to authenticated;
grant execute on function public.set_invoice_paid(uuid, date) to authenticated;
grant execute on function public.invoice_reference(text, text) to authenticated;
