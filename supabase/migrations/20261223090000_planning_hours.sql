-- Planning et heures : heure du rendez-vous sur le devis, heures de travail des employés.
-- Relançable sans erreur. Ajoute deux colonnes facultatives à quotes (aucune donnée modifiée).

alter table public.quotes add column if not exists move_time time;
alter table public.quotes add column if not exists move_end_time time;

-- save_quote : prend en compte l'heure du rendez-vous (le reste est inchangé)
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

-- Heures de travail (une ligne par employé et par journée ou intervention)
create table if not exists public.work_entries (
  id uuid primary key default gen_random_uuid(),
  work_date date not null,
  -- employé : identifiant de la liste de Paramètres → Équipe, et son nom au moment de la saisie
  employee_id text not null,
  employee_name text not null default '',
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 0 check (break_minutes >= 0 and break_minutes < 1440),
  quote_id uuid references public.quotes (id) on delete set null,
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint work_entries_times check (end_time > start_time),
  -- la pause est contrôlée seulement si la fin est après le début (sinon work_entries_times s'applique)
  constraint work_entries_break check (end_time <= start_time or break_minutes * interval '1 minute' < end_time - start_time)
);

create index if not exists work_entries_date_idx on public.work_entries (work_date desc);
create index if not exists work_entries_quote_idx on public.work_entries (quote_id);
create index if not exists work_entries_employee_idx on public.work_entries (employee_id, work_date);

drop trigger if exists work_entries_touch on public.work_entries;
create trigger work_entries_touch before update on public.work_entries
  for each row execute function public.touch_updated_at();

alter table public.work_entries enable row level security;

drop policy if exists work_entries_select on public.work_entries;
create policy work_entries_select on public.work_entries for select to authenticated using (public.is_member());
drop policy if exists work_entries_insert on public.work_entries;
create policy work_entries_insert on public.work_entries for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
-- modification et suppression : le patron, ou la personne qui a saisi les heures
drop policy if exists work_entries_update on public.work_entries;
create policy work_entries_update on public.work_entries for update to authenticated
  using (public.is_owner() or (public.is_member() and created_by = auth.uid()))
  with check (public.is_member());
drop policy if exists work_entries_delete on public.work_entries;
create policy work_entries_delete on public.work_entries for delete to authenticated
  using (public.is_owner() or (public.is_member() and created_by = auth.uid()));

revoke all on public.work_entries from anon;
grant select, insert, update, delete on public.work_entries to authenticated;
