-- Adresses structurées : rue et numéro (colonnes *_address existantes), NPA, ville, pays.
-- Pour les adresses de départ et d'arrivée des devis, et l'adresse des clients.
-- Relançable sans erreur. Ajoute seulement des colonnes (aucune donnée modifiée ni supprimée).

alter table public.quotes add column if not exists origin_zip text not null default '';
alter table public.quotes add column if not exists origin_city text not null default '';
alter table public.quotes add column if not exists origin_country text not null default 'CH';
alter table public.quotes add column if not exists dest_zip text not null default '';
alter table public.quotes add column if not exists dest_city text not null default '';
alter table public.quotes add column if not exists dest_country text not null default 'CH';

alter table public.clients add column if not exists zip text not null default '';
alter table public.clients add column if not exists city text not null default '';
alter table public.clients add column if not exists country text not null default 'CH';

-- save_quote : enregistre aussi NPA, ville et pays (le reste est inchangé)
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
    -- NPA, ville, pays (absents du message = inchangés : anciennes versions de l'app)
    origin_zip = case when p ? 'origin_zip' then coalesce(p->>'origin_zip', '') else origin_zip end,
    origin_city = case when p ? 'origin_city' then coalesce(p->>'origin_city', '') else origin_city end,
    origin_country = case when p ? 'origin_country' then coalesce(nullif(p->>'origin_country', ''), 'CH') else origin_country end,
    dest_zip = case when p ? 'dest_zip' then coalesce(p->>'dest_zip', '') else dest_zip end,
    dest_city = case when p ? 'dest_city' then coalesce(p->>'dest_city', '') else dest_city end,
    dest_country = case when p ? 'dest_country' then coalesce(nullif(p->>'dest_country', ''), 'CH') else dest_country end,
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
    cancelled_at = nullif(p->>'cancelled_at', '')::timestamptz,
    no_reminder = coalesce((p->>'no_reminder')::boolean, no_reminder),
    auto_reminder = coalesce((p->>'auto_reminder')::boolean, auto_reminder),
    -- heure du rendez-vous (facultative) ; absente du message = inchangée (anciennes versions de l'app)
    move_time = case when p ? 'move_time' then nullif(p->>'move_time', '')::time else move_time end,
    move_end_time = case when p ? 'move_end_time' then nullif(p->>'move_end_time', '')::time else move_end_time end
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

revoke execute on function public.save_quote(jsonb) from public, anon;
grant execute on function public.save_quote(jsonb) to authenticated;
