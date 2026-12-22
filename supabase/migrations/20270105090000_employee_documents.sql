-- Employés : documents (contrat, assurance, fiche de salaire, autre) dans le stockage privé « employee-docs ».
-- Réservés au patron : ni les autres membres ni les visiteurs ne les voient. Nouvelle table, aucune donnée modifiée. Relançable.

create table if not exists public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  -- identifiant de l'employé dans Réglages (liste de l'équipe)
  employee_id text not null,
  kind text not null default 'autre' check (kind in ('contrat', 'assurance', 'salaire', 'autre')),
  title text not null default '',
  -- date du document (ex. mois de la fiche de salaire), facultative
  doc_date date,
  file_path text not null unique,
  file_name text not null default '',
  mime_type text not null default '',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists employee_documents_employee_idx on public.employee_documents (employee_id, created_at desc);

alter table public.employee_documents enable row level security;

drop policy if exists employee_documents_select on public.employee_documents;
create policy employee_documents_select on public.employee_documents for select to authenticated using (public.is_owner());
drop policy if exists employee_documents_insert on public.employee_documents;
create policy employee_documents_insert on public.employee_documents for insert to authenticated
  with check (public.is_owner() and created_by = auth.uid());
drop policy if exists employee_documents_update on public.employee_documents;
create policy employee_documents_update on public.employee_documents for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists employee_documents_delete on public.employee_documents;
create policy employee_documents_delete on public.employee_documents for delete to authenticated using (public.is_owner());

revoke all on public.employee_documents from anon;
grant select, insert, update, delete on public.employee_documents to authenticated;

-- Stockage privé (lecture par lien signé de courte durée) : PDF et images, 15 Mo au plus
insert into storage.buckets (id, name, public)
values ('employee-docs', 'employee-docs', false)
on conflict (id) do nothing;
update storage.buckets
   set public = false,
       file_size_limit = 15728640,
       allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp']
 where id = 'employee-docs';

drop policy if exists employee_docs_select on storage.objects;
create policy employee_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'employee-docs' and public.is_owner());
drop policy if exists employee_docs_insert on storage.objects;
create policy employee_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'employee-docs' and public.is_owner());
drop policy if exists employee_docs_delete on storage.objects;
create policy employee_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'employee-docs' and public.is_owner());

notify pgrst, 'reload schema';
