-- Vérification de l'installation : à coller dans Supabase → SQL Editor → Run (fichier à ouvrir sur GitHub, bouton Raw).
-- LECTURE SEULE : ne modifie rien. Une ligne par migration (et pour la tâche du matin) :
-- « ✓ fait » ou « ✗ à lancer » avec le fichier à coller (dossier supabase/migrations/ sur GitHub).
with checks(ordre, fichier, fait) as (
  values
    (1,  '20261220090000_schema.sql', to_regclass('public.quotes') is not null),
    (2,  '20261220090100_rls.sql', to_regprocedure('public.is_member()') is not null),
    (3,  '20261220090200_functions.sql', to_regprocedure('public.create_quote(jsonb)') is not null
                                          or exists (select 1 from pg_proc where proname = 'create_quote' and pronamespace = 'public'::regnamespace)),
    (4,  '20261220120000_reminders.sql', exists (select 1 from information_schema.columns
                                          where table_schema = 'public' and table_name = 'quotes' and column_name = 'no_reminder')),
    (5,  '20261221090000_invoices.sql', to_regclass('public.invoices') is not null),
    (6,  '20261222090000_expenses.sql', to_regclass('public.expenses') is not null
                                          and exists (select 1 from storage.buckets where id = 'receipts')),
    (7,  '20261223090000_planning_hours.sql', to_regclass('public.work_entries') is not null),
    (8,  '20261224090000_quote_lock.sql', exists (select 1 from pg_trigger where tgname = 'quotes_locked')),
    (9,  '20261225090000_reference_month.sql', to_regprocedure('public.invoice_reference(text,text,date)') is not null),
    (10, '20261226090000_push.sql', to_regclass('public.push_subscriptions') is not null),
    (11, '20261227090000_reopen_guard.sql', exists (select 1 from pg_trigger where tgname = 'quotes_guard_reopen')),
    (12, '20261228090000_requests.sql', to_regclass('public.quote_requests') is not null),
    (13, '20261229090000_request_links.sql', to_regclass('public.request_links') is not null),
    (14, '20261230090000_structured_address.sql', exists (select 1 from information_schema.columns
                                          where table_schema = 'public' and table_name = 'quotes' and column_name = 'origin_zip')
                                          and exists (select 1 from pg_proc where proname = 'save_quote' and prosrc like '%origin_zip%')),
    (15, '20261231090000_request_links_48h.sql', exists (select 1 from information_schema.columns
                                          where table_schema = 'public' and table_name = 'request_links' and column_name = 'expires_at'
                                            and column_default like '%48:00:00%')),
    (16, '20261231100000_request_quote_delete.sql', exists (select 1 from pg_trigger where tgname = 'quotes_reopen_request')),
    (17, '20270101090000_invoice_payment_method.sql', exists (select 1 from information_schema.columns
                                          where table_schema = 'public' and table_name = 'invoices' and column_name = 'payment_method')
                                          and to_regprocedure('public.set_invoice_paid(uuid,date,text)') is not null),
    (18, '20270102090000_invoice_payment_required.sql', exists (select 1 from pg_trigger where tgname = 'invoices_payment_locked')),
    (19, '20270103090000_quote_delete_cancelled.sql', exists (select 1 from pg_policies
                                          where schemaname = 'public' and tablename = 'quotes' and policyname = 'quotes_delete')),
    (20, '20270104090000_work_entries_no_duplicate.sql', exists (select 1 from pg_trigger where tgname = 'work_entries_no_duplicate')),
    (21, '20270105090000_employee_documents.sql', to_regclass('public.employee_documents') is not null
                                          and exists (select 1 from storage.buckets where id = 'employee-docs')),
    (22, '20270106090000_request_photos.sql', exists (select 1 from information_schema.columns
                                          where table_schema = 'public' and table_name = 'quote_requests' and column_name = 'photos')
                                          and exists (select 1 from storage.buckets where id = 'request-photos')),
    (23, '20270107090000_quote_inventory.sql', exists (select 1 from information_schema.columns
                                          where table_schema = 'public' and table_name = 'quotes' and column_name = 'inventory')
                                          and exists (select 1 from pg_proc where proname = 'save_quote' and prosrc like '%inventory%')),
    (90, 'cron_notify.sql (notifications du matin)',
         case when to_regclass('cron.job') is null then false
              else (xpath('/row/n/text()', query_to_xml(
                     'select count(*) as n from cron.job where jobname = ''notifications-matin''', false, false, '')))[1]::text::int > 0
         end)
)
select fichier as "étape", case when fait then '✓ fait' else '✗ à lancer' end as "état"
from checks
order by ordre;
