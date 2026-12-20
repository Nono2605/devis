-- Phase 1 : numérotation atomique, création et enregistrement des devis. Relançable.

-- next_number('quote') → D-2027-001 ; next_number('invoice') → F-2027-0001.
-- Repart à 1 chaque année (heure de Zurich). Atomique : la ligne du compteur est
-- verrouillée par l'upsert jusqu'à la fin de la transaction, donc pas de doublon ;
-- si la transaction échoue, l'incrément est annulé (pas de trou).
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
    else raise exception 'Compteur inconnu : %', p_key;
  end case;

  insert into public.counters as c (key, year, value) values (p_key, y, 1)
  on conflict (key) do update
    set value = case when c.year = excluded.year then c.value + 1 else 1 end,
        year = excluded.year
  returning value into v;

  return format('%s-%s-%s', prefix, y, lpad(v::text, greatest(width, length(v::text)), '0'));
end $$;

-- Recale un compteur sur le plus grand numéro existant de l'année (après un import).
create or replace function public.sync_quote_counter() returns void
language plpgsql security definer set search_path = public as $$
declare
  y int := extract(year from (now() at time zone 'Europe/Zurich'))::int;
  m int;
begin
  if not public.is_member() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select coalesce(max(substring(number from '^D-\d{4}-(\d+)$')::int), 0) into m
  from public.quotes where number like format('D-%s-%%', y);
  insert into public.counters as c (key, year, value) values ('quote', y, m)
  on conflict (key) do update
    set value = greatest(case when c.year = excluded.year then c.value else 0 end, excluded.value),
        year = excluded.year;
end $$;

-- Crée un devis numéroté + l'événement « created », en une transaction.
-- security invoker : la RLS s'applique.
create or replace function public.create_quote(p jsonb default '{}'::jsonb) returns public.quotes
language plpgsql security invoker set search_path = public as $$
declare
  q public.quotes;
begin
  insert into public.quotes (number, client_id, vat_rate, valid_until, source)
  values (
    public.next_number('quote'),
    nullif(p->>'client_id', '')::uuid,
    nullif(p->>'vat_rate', '')::numeric,
    nullif(p->>'valid_until', '')::date,
    coalesce(nullif(p->>'source', ''), 'manual')
  )
  returning * into q;
  insert into public.quote_events (quote_id, type) values (q.id, 'created');
  return q;
end $$;

-- Enregistre un devis et ses lignes en une transaction (lignes absentes supprimées).
create or replace function public.save_quote(p jsonb) returns public.quotes
language plpgsql security invoker set search_path = public as $$
declare
  q public.quotes;
  lines jsonb := coalesce(p->'lines', '[]'::jsonb);
begin
  update public.quotes set
    client_id = nullif(p->>'client_id', '')::uuid,
    status = p->>'status',
    origin_address = coalesce(p->>'origin_address', ''),
    origin_floor = coalesce(p->>'origin_floor', ''),
    origin_elevator = coalesce((p->>'origin_elevator')::boolean, false),
    dest_address = coalesce(p->>'dest_address', ''),
    dest_floor = coalesce(p->>'dest_floor', ''),
    dest_elevator = coalesce((p->>'dest_elevator')::boolean, false),
    move_date = nullif(p->>'move_date', '')::date,
    volume = coalesce(p->>'volume', ''),
    notes = coalesce(p->>'notes', ''),
    discount = coalesce((p->>'discount')::numeric, 0),
    vat_rate = nullif(p->>'vat_rate', '')::numeric,
    total_ht = coalesce((p->>'total_ht')::numeric, 0),
    total_vat = coalesce((p->>'total_vat')::numeric, 0),
    total = coalesce((p->>'total')::numeric, 0),
    valid_until = nullif(p->>'valid_until', '')::date,
    sent_at = nullif(p->>'sent_at', '')::timestamptz,
    accepted_at = nullif(p->>'accepted_at', '')::timestamptz,
    refused_at = nullif(p->>'refused_at', '')::timestamptz,
    cancelled_at = nullif(p->>'cancelled_at', '')::timestamptz
  where id = (p->>'id')::uuid
  returning * into q;

  if not found then
    raise exception 'Devis introuvable' using errcode = 'P0002';
  end if;

  delete from public.quote_lines ql
  where ql.quote_id = q.id
    and ql.id not in (select (l->>'id')::uuid from jsonb_array_elements(lines) l where l ? 'id');

  insert into public.quote_lines (id, quote_id, position, description, quantity, unit, unit_price)
  select
    coalesce(nullif(l->>'id', '')::uuid, gen_random_uuid()),
    q.id,
    (ord - 1)::int,
    coalesce(l->>'description', ''),
    coalesce((l->>'quantity')::numeric, 0),
    coalesce(l->>'unit', ''),
    coalesce((l->>'unit_price')::numeric, 0)
  from jsonb_array_elements(lines) with ordinality as t(l, ord)
  on conflict (id) do update set
    position = excluded.position,
    description = excluded.description,
    quantity = excluded.quantity,
    unit = excluded.unit,
    unit_price = excluded.unit_price
  where public.quote_lines.quote_id = q.id;

  return q;
end $$;

revoke execute on function public.next_number(text) from public, anon;
revoke execute on function public.sync_quote_counter() from public, anon;
revoke execute on function public.create_quote(jsonb) from public, anon;
revoke execute on function public.save_quote(jsonb) from public, anon;
grant execute on function public.next_number(text) to authenticated;
grant execute on function public.sync_quote_counter() to authenticated;
grant execute on function public.create_quote(jsonb) to authenticated;
grant execute on function public.save_quote(jsonb) to authenticated;
