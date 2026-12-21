-- Dépenses : tickets et justificatifs (photo dans le stockage privé « receipts »).
-- Relançable sans erreur ; ne supprime rien.

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null default current_date,
  -- montant TTC payé, au centime (un ticket de carburant n'est pas arrondi à 0.05)
  amount numeric(12, 2) not null check (amount > 0),
  -- TVA indiquée sur le ticket, facultative
  vat_amount numeric(12, 2) check (vat_amount is null or vat_amount >= 0),
  supplier text not null default '',
  category text not null default '',
  -- card : carte de l'entreprise · cash : espèces · transfer : virement / facture · personal : payé de sa poche
  payment text not null default 'card' check (payment in ('card', 'cash', 'transfer', 'personal')),
  reimbursed_at date,
  quote_id uuid references public.quotes (id) on delete set null,
  note text not null default '',
  photo_path text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_reimbursed_personal check (reimbursed_at is null or payment = 'personal')
);

create index if not exists expenses_spent_on_idx on public.expenses (spent_on desc);
create index if not exists expenses_quote_idx on public.expenses (quote_id);

drop trigger if exists expenses_touch on public.expenses;
create trigger expenses_touch before update on public.expenses
  for each row execute function public.touch_updated_at();

alter table public.expenses enable row level security;

drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to authenticated using (public.is_member());
drop policy if exists expenses_insert on public.expenses;
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
drop policy if exists expenses_update on public.expenses;
create policy expenses_update on public.expenses for update to authenticated
  using (public.is_member()) with check (public.is_member());
-- suppression : le patron, ou la personne qui a saisi le ticket
drop policy if exists expenses_delete on public.expenses;
create policy expenses_delete on public.expenses for delete to authenticated
  using (public.is_owner() or (public.is_member() and created_by = auth.uid()));

revoke all on public.expenses from anon;
grant select, insert, update, delete on public.expenses to authenticated;

-- Stockage privé des photos de tickets (lecture par URL signée uniquement)
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists receipts_select on storage.objects;
create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_member());
drop policy if exists receipts_insert on storage.objects;
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_member());
drop policy if exists receipts_delete on storage.objects;
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and public.is_member());
