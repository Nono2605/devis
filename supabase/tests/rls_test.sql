-- Tests RLS / numérotation / règles métier, sur la base de test locale.
-- Simule des requêtes « anon », d'un inconnu connecté, d'un employé (staff) et du patron (owner).
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = warning;

create schema if not exists tests;
grant usage on schema tests to anon, authenticated;

-- Nombre de lignes visibles, ou -1 si l'accès est refusé
create or replace function tests.visible(q text) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*) from (%s) t', q) into n;
  return n;
exception when insufficient_privilege then return -1;
end $$;

-- Vrai si la requête lève une erreur
create or replace function tests.fails(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then return true;
end $$;

-- Nombre de lignes touchées par un update/delete (0 si la RLS bloque)
create or replace function tests.affected(q text) returns int language plpgsql as $$
declare n int;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
exception when insufficient_privilege then return -1;
end $$;

create or replace function tests.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'ÉCHEC : %', label; end if;
  raise notice 'ok — %', label;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- Jeu de données (en superutilisateur, RLS ignorée)
truncate public.request_links, public.quote_requests, public.push_subscriptions, public.push_log, public.work_entries, public.expenses, public.invoice_events, public.invoices, public.quote_events, public.quote_lines, public.quote_photos, public.quotes, public.clients,
  public.members, public.counters restart identity cascade;
delete from storage.objects;
delete from auth.users;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'patron@example.ch'),
  ('00000000-0000-0000-0000-00000000000b', 'employe@example.ch'),
  ('00000000-0000-0000-0000-00000000000c', 'inconnu@example.ch');
insert into public.members (user_id, role, name) values
  ('00000000-0000-0000-0000-00000000000a', 'owner', 'Calvin'),
  ('00000000-0000-0000-0000-00000000000b', 'staff', 'Employé');
insert into public.clients (id, name, phone) values ('11111111-1111-1111-1111-111111111111', 'Client test', '079 123 45 67');
insert into public.quotes (id, number, client_id, status, sent_at)
values ('22222222-2222-2222-2222-222222222222', 'D-2000-001', '11111111-1111-1111-1111-111111111111', 'envoye', now());
insert into public.quote_events (quote_id, type) values ('22222222-2222-2222-2222-222222222222', 'sent');

set client_min_messages = notice;

------------------------------------------------------------------ anon
begin;
set local role anon;
select tests.ok(tests.visible('select * from public.quotes') <= 0, 'anon : aucun devis lisible');
select tests.ok(tests.visible('select * from public.clients') <= 0, 'anon : aucun client lisible');
select tests.ok(tests.visible('select * from public.members') <= 0, 'anon : aucun membre lisible');
select tests.ok(tests.visible('select * from public.settings') <= 0, 'anon : paramètres illisibles');
select tests.ok(tests.visible('select * from public.quote_events') <= 0, 'anon : historique illisible');
select tests.ok(tests.visible('select * from public.quote_lines') <= 0, 'anon : lignes illisibles');
select tests.ok(tests.fails($$select public.next_number('quote')$$), 'anon : pas de numérotation');
select tests.ok(tests.fails($$insert into public.clients (name) values ('pirate')$$), 'anon : pas d''écriture');
rollback;

------------------------------------------------------------------ connecté mais pas membre
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.visible('select * from public.quotes') = 0, 'non-membre : 0 devis');
select tests.ok(tests.visible('select * from public.clients') = 0, 'non-membre : 0 client');
select tests.ok(tests.visible('select * from public.settings') = 0, 'non-membre : 0 paramètre');
select tests.ok(tests.fails($$select public.next_number('quote')$$), 'non-membre : pas de numérotation');
select tests.ok(tests.fails($$select public.create_quote()$$), 'non-membre : pas de création de devis');
select tests.ok(tests.fails($$insert into public.clients (name) values ('x')$$), 'non-membre : pas de client');
select tests.ok(tests.fails($$insert into public.members (user_id, role) values ('00000000-0000-0000-0000-00000000000c', 'owner')$$),
  'non-membre : ne peut pas s''ajouter comme membre');
rollback;

------------------------------------------------------------------ employé (staff)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select tests.ok(tests.visible('select * from public.quotes') = 1, 'staff : voit les devis');
select tests.ok(tests.visible('select * from public.members') = 2, 'staff : voit les membres');

create temp table q1 on commit drop as select * from public.create_quote('{"vat_rate": "8.1"}');
create temp table q2 on commit drop as select * from public.create_quote();
select tests.ok((select number from q1) = format('D-%s-001', extract(year from now() at time zone 'Europe/Zurich')),
  'numérotation : D-AAAA-001');
select tests.ok((select number from q2) = format('D-%s-002', extract(year from now() at time zone 'Europe/Zurich')),
  'numérotation : D-AAAA-002');
select tests.ok((select vat_rate from q1) = 8.1, 'create_quote : taux de TVA repris');
select tests.ok((select count(*) from public.quote_events e join q1 on e.quote_id = q1.id
  where e.type = 'created' and e.created_by = '00000000-0000-0000-0000-00000000000b') = 1,
  'create_quote : événement « created » avec l''utilisateur');

-- save_quote : lignes ajoutées, réordonnées, supprimées
select public.save_quote(jsonb_build_object(
  'id', (select id from q1), 'status', 'brouillon', 'client_id', '11111111-1111-1111-1111-111111111111',
  'total', 520, 'move_date', '2027-03-01',
  'lines', jsonb_build_array(
    jsonb_build_object('id', '33333333-3333-3333-3333-333333333331', 'description', 'A', 'quantity', 2, 'unit_price', 100),
    jsonb_build_object('id', '33333333-3333-3333-3333-333333333332', 'description', 'B', 'quantity', 1, 'unit_price', 320))));
select tests.ok((select count(*) from public.quote_lines where quote_id = (select id from q1)) = 2, 'save_quote : 2 lignes');
select public.save_quote(jsonb_build_object(
  'id', (select id from q1), 'status', 'brouillon', 'total', 320,
  'lines', jsonb_build_array(
    jsonb_build_object('id', '33333333-3333-3333-3333-333333333332', 'description', 'B modifiée', 'quantity', 1, 'unit_price', 320))));
select tests.ok((select string_agg(description || ':' || position, ',') from public.quote_lines where quote_id = (select id from q1))
  = 'B modifiée:0', 'save_quote : ligne supprimée, autre mise à jour et repositionnée');
select tests.ok((select total from public.quotes where id = (select id from q1)) = 320, 'save_quote : total enregistré');
select tests.ok((select client_id from public.quotes where id = (select id from q1)) is null, 'save_quote : client retiré');
select tests.ok(tests.fails($$select public.save_quote('{"id":"99999999-9999-9999-9999-999999999999","status":"brouillon"}')$$),
  'save_quote : devis inconnu refusé');
select tests.ok(tests.fails(format($$select public.save_quote('{"id":"%s","status":"nimporte"}')$$, (select id from q1))),
  'save_quote : statut invalide refusé');

-- Historique : ajout oui, modification/suppression non, usurpation non
select tests.ok(not tests.fails($$insert into public.quote_events (quote_id, type, channel, message)
  values ('22222222-2222-2222-2222-222222222222', 'reminder', 'whatsapp', 'Bonjour')$$), 'staff : ajoute une relance');
select tests.ok(tests.affected($$update public.quote_events set message = 'falsifié'$$) <= 0, 'historique : non modifiable');
select tests.ok(tests.affected($$delete from public.quote_events$$) <= 0, 'historique : non supprimable');
select tests.ok(tests.fails($$insert into public.quote_events (quote_id, type, created_by)
  values ('22222222-2222-2222-2222-222222222222', 'note', '00000000-0000-0000-0000-00000000000a')$$),
  'historique : impossible d''écrire au nom d''un autre');

-- Suppression : brouillon jamais envoyé seulement
select tests.ok(tests.affected($$delete from public.quotes where id = '22222222-2222-2222-2222-222222222222'$$) = 0,
  'devis envoyé : non supprimable');
select tests.ok(tests.affected(format($$delete from public.quotes where id = '%s'$$, (select id from q2))) = 1,
  'brouillon : supprimable');
create temp table q3 on commit drop as select * from public.create_quote();
select public.save_quote(format('{"id":"%s","status":"annule"}', id)::jsonb) from q3;
select tests.ok(tests.affected(format($$delete from public.quotes where id = '%s'$$, (select id from q3))) = 1,
  'devis annulé : supprimable');

-- Paramètres et membres : réservés au patron
select tests.ok(tests.affected($$update public.settings set data = '{"x":1}'$$) = 0, 'staff : paramètres non modifiables');
select tests.ok(tests.affected($$update public.members set role = 'owner'$$) = 0, 'staff : ne peut pas se promouvoir');
select tests.ok(tests.fails($$update public.counters set value = 0$$) or tests.affected($$update public.counters set value = 0$$) = 0,
  'staff : compteurs non modifiables directement');
rollback;

------------------------------------------------------------------ patron (owner)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(tests.affected($$update public.settings set data = '{"vat":{"enabled":true}}'$$) = 1, 'owner : modifie les paramètres');
select tests.ok(not tests.fails($$insert into public.members (user_id, role, name) values ('00000000-0000-0000-0000-00000000000c', 'staff', 'Nouveau')$$),
  'owner : ajoute un membre');
rollback;

------------------------------------------------------------------ compteur : nouvelle année, grands numéros
begin;
update public.counters set year = 1999, value = 57 where key = 'quote';
insert into public.counters (key, year, value) values ('quote', 1999, 57) on conflict do nothing;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(public.next_number('quote') like 'D-____-001', 'nouvelle année : repart à 001');
reset role;
update public.counters set value = 999 where key = 'quote';
set local role authenticated;
select tests.ok(public.next_number('quote') like 'D-____-1000', 'au-delà de 999 : D-AAAA-1000');
select tests.ok(public.next_number('invoice') like 'F-____-0001', 'factures : F-AAAA-0001');
rollback;

------------------------------------------------------------------ recalage du compteur après import
begin;
insert into public.quotes (number) values (format('D-%s-041', extract(year from now() at time zone 'Europe/Zurich')));
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.sync_quote_counter();
select tests.ok(public.next_number('quote') like 'D-____-042', 'après import : le compteur reprend après le plus grand numéro');
rollback;

------------------------------------------------------------------ phase 2 : options de relance
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"envoye","no_reminder":true,"auto_reminder":true}');
select tests.ok((select no_reminder and auto_reminder from public.quotes where id = '22222222-2222-2222-2222-222222222222'),
  'save_quote : options de relance enregistrées');
select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"envoye"}');
select tests.ok((select no_reminder and auto_reminder from public.quotes where id = '22222222-2222-2222-2222-222222222222'),
  'save_quote : options conservées si absentes du message');
rollback;

------------------------------------------------------------------ phase 3 : factures
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';

select tests.ok(public.invoice_reference('21000000000313947143000901', 'CH44 3199 9123 0008 8901 2') = '210000000003139471430009017',
  'référence QR (QRR) : chiffre de contrôle modulo 10 récursif');
select tests.ok(public.invoice_reference('539007547034', 'CH93 0076 2011 6238 5295 7') = 'RF18539007547034',
  'référence créancier (SCOR) ISO 11649 avec un IBAN ordinaire');
select tests.ok(public.invoice_reference('F-2026-0001', '') is null, 'sans IBAN : pas de référence');

insert into public.invoices (id, quote_id, client_id, snapshot, total)
values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222',
        '11111111-1111-1111-1111-111111111111', '{"totals":{"total":100}}', 100);
select tests.ok(tests.fails($$insert into public.invoices (status, number) values ('issued', 'F-1999-0001')$$),
  'impossible de créer une facture déjà émise');
select tests.ok(tests.affected($$update public.invoices set total = 120, snapshot = '{"totals":{"total":120}}'
  where id = '33333333-3333-3333-3333-333333333333'$$) = 1, 'brouillon modifiable');
select tests.ok(tests.fails($$update public.invoices set status = 'issued', number = 'F-1999-0002'
  where id = '33333333-3333-3333-3333-333333333333'$$), 'émission directe refusée (passer par issue_invoice)');

select public.issue_invoice('33333333-3333-3333-3333-333333333333',
  '{"totals":{"total":150.05},"bank":{"iban":"CH93 0076 2011 6238 5295 7"}}', null, current_date + 30);
select tests.ok((select number like 'F-____-0001' and status = 'issued' and total = 150.05 and qr_reference like 'RF%'
                   and issue_date is not null from public.invoices where id = '33333333-3333-3333-3333-333333333333'),
  'émission : numéro F-AAAA-0001, total figé, référence SCOR');
select tests.ok((select qr_reference = public.invoice_reference(number, 'CH93 0076 2011 6238 5295 7', issue_date)
                   and substr(qr_reference, 5) = to_char(issue_date, 'MM') || substr(number, 5, 2) || '0001'
                 from public.invoices where id = '33333333-3333-3333-3333-333333333333'),
  'référence : mois et année d''émission puis numéro (RFcc MMAA NNNN)');
select tests.ok(public.invoice_reference('F-2026-0002', 'CH93 0076 2011 6238 5295 7', '2026-12-21') ~ '^RF\d{2}12260002$'
            and public.invoice_reference('F-2026-0040', 'CH93 0076 2011 6238 5295 7', '2027-01-02') ~ '^RF\d{2}01260040$',
  'référence : même calcul que l''app (année du numéro, mois de la date)');
select tests.ok(exists (select 1 from public.quote_events where quote_id = '22222222-2222-2222-2222-222222222222' and type = 'invoiced'),
  'émission : événement « facturé » sur le devis');
select tests.ok(tests.fails($$select public.issue_invoice('33333333-3333-3333-3333-333333333333', '{}', null, null)$$),
  'une facture ne s''émet qu''une fois');
select tests.ok(tests.fails($$update public.invoices set total = 1 where id = '33333333-3333-3333-3333-333333333333'$$),
  'facture émise : montant non modifiable');
select tests.ok(tests.fails($$update public.invoices set snapshot = '{}' where id = '33333333-3333-3333-3333-333333333333'$$),
  'facture émise : snapshot non modifiable');
select tests.ok(tests.fails($$update public.invoices set status = 'cancelled' where id = '33333333-3333-3333-3333-333333333333'$$),
  'annulation directe refusée (passer par un avoir)');
select tests.ok(tests.fails($$delete from public.invoices where id = '33333333-3333-3333-3333-333333333333'$$)
                or tests.affected($$delete from public.invoices where id = '33333333-3333-3333-3333-333333333333'$$) = 0,
  'facture émise : suppression refusée');

select tests.ok(tests.fails($$select public.set_invoice_paid('33333333-3333-3333-3333-333333333333', current_date)$$),
  'payée sans moyen de paiement : refusé');
select public.set_invoice_paid('33333333-3333-3333-3333-333333333333', current_date, 'twint');
select tests.ok((select status = 'paid' and paid_at = current_date and payment_method = 'twint' from public.invoices where id = '33333333-3333-3333-3333-333333333333'),
  'payée avec la date et le moyen de paiement (TWINT)');
select tests.ok((select message like '% · TWINT' from public.invoice_events
                 where invoice_id = '33333333-3333-3333-3333-333333333333' and type = 'paid' order by id desc limit 1),
  'historique : date et moyen de paiement');
select tests.ok(tests.fails($$select public.set_invoice_paid('33333333-3333-3333-3333-333333333333', current_date, 'cash')$$),
  'facture payée : moyen de paiement non modifiable (fonction)');
select tests.ok(tests.fails($$update public.invoices set payment_method = 'cash' where id = '33333333-3333-3333-3333-333333333333'$$),
  'facture payée : moyen de paiement non modifiable (mise à jour directe)');
select tests.ok(tests.fails($$update public.invoices set payment_method = null where id = '33333333-3333-3333-3333-333333333333'$$),
  'facture payée : moyen de paiement obligatoire');
select public.set_invoice_paid('33333333-3333-3333-3333-333333333333', null);
select tests.ok((select status = 'issued' and paid_at is null and payment_method is null from public.invoices where id = '33333333-3333-3333-3333-333333333333'),
  'retour à « non payée » (moyen de paiement effacé)');
select tests.ok(tests.fails($$select public.set_invoice_paid('33333333-3333-3333-3333-333333333333', current_date, 'bitcoin')$$),
  'moyen de paiement inconnu refusé');

-- facture avec QR-IBAN : référence QR
insert into public.invoices (id, client_id, snapshot) values ('44444444-4444-4444-4444-444444444444', '11111111-1111-1111-1111-111111111111', '{}');
select public.issue_invoice('44444444-4444-4444-4444-444444444444',
  '{"totals":{"total":10},"bank":{"iban":"CH44 3199 9123 0008 8901 2"}}', null, null);
select tests.ok((select number like 'F-____-0002' and qr_reference ~ '^\d{27}$' from public.invoices where id = '44444444-4444-4444-4444-444444444444'),
  'numérotation sans trou (0002) et référence QR avec un QR-IBAN');

-- avoir
insert into public.invoices (id, kind, credit_note_for, client_id, snapshot)
values ('55555555-5555-5555-5555-555555555555', 'credit_note', '33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', '{}');
select public.issue_invoice('55555555-5555-5555-5555-555555555555', '{"totals":{"total":150.05}}', null, null);
select tests.ok((select number like 'A-____-0001' and qr_reference is null from public.invoices where id = '55555555-5555-5555-5555-555555555555'),
  'avoir : numéro A-AAAA-0001, sans référence de paiement');
select tests.ok((select status = 'cancelled' from public.invoices where id = '33333333-3333-3333-3333-333333333333'),
  'avoir émis : la facture d''origine est annulée');
select tests.ok(tests.fails($$select public.set_invoice_paid('33333333-3333-3333-3333-333333333333', current_date, 'cash')$$),
  'facture annulée : plus de changement de statut');
select tests.ok(tests.fails($$select public.set_invoice_paid('55555555-5555-5555-5555-555555555555', current_date, 'cash')$$),
  'un avoir ne se « paie » pas');
select tests.ok(tests.fails($$insert into public.invoices (kind) values ('credit_note')$$),
  'un avoir porte forcément sur une facture');

-- brouillon supprimable, événements immuables
insert into public.invoices (id, snapshot) values ('66666666-6666-6666-6666-666666666666', '{}');
select tests.ok(tests.affected($$delete from public.invoices where id = '66666666-6666-6666-6666-666666666666'$$) = 1,
  'brouillon de facture supprimable');
select tests.ok(tests.affected($$update public.invoice_events set message = 'x'$$) = 0
                and tests.affected($$delete from public.invoice_events$$) = 0,
  'historique des factures : ni modification ni suppression');

-- inconnu connecté et visiteur
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.visible('select * from public.invoices') = 0, 'non-membre : aucune facture visible');
select tests.ok(tests.fails($$insert into public.invoices (snapshot) values ('{}')$$), 'non-membre : création refusée');
select tests.ok(tests.fails($$select public.issue_invoice('44444444-4444-4444-4444-444444444444', '{}', null, null)$$),
  'non-membre : émission refusée');
reset role;
set local role anon;
select tests.ok(tests.visible('select * from public.invoices') = -1 and tests.visible('select * from public.invoice_events') = -1,
  'visiteur (anon) : factures inaccessibles');
rollback;

------------------------------------------------------------------ dépenses (phase 4)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select tests.ok(not tests.fails($$insert into public.expenses (id, amount, supplier, payment, quote_id)
  values ('77777777-7777-7777-7777-777777777777', 87.43, 'Station', 'personal', '22222222-2222-2222-2222-222222222222')$$),
  'employé : saisie d''un ticket (montant au centime)');
select tests.ok((select created_by = '00000000-0000-0000-0000-00000000000b' from public.expenses where id = '77777777-7777-7777-7777-777777777777'),
  'ticket : auteur enregistré');
select tests.ok(tests.fails($$insert into public.expenses (amount, created_by) values (10, '00000000-0000-0000-0000-00000000000a')$$),
  'employé : impossible de saisir au nom d''un autre');
select tests.ok(tests.fails($$insert into public.expenses (amount) values (0)$$), 'montant nul refusé');
select tests.ok(tests.fails($$insert into public.expenses (amount, payment) values (5, 'bitcoin')$$), 'mode de paiement inconnu refusé');
select tests.ok(tests.fails($$insert into public.expenses (amount, payment, reimbursed_at) values (5, 'card', current_date)$$),
  'remboursement seulement pour une dépense payée de sa poche');
select tests.ok(tests.affected($$update public.expenses set reimbursed_at = current_date where id = '77777777-7777-7777-7777-777777777777'$$) = 1,
  'ticket marqué remboursé');
select tests.ok(not tests.fails($$insert into storage.objects (bucket_id, name) values ('receipts', '77777777-7777-7777-7777-777777777777/a.jpg')$$),
  'employé : envoi d''une photo de ticket');
select tests.ok(tests.visible($$select * from storage.objects where bucket_id = 'receipts'$$) = 1, 'employé : photo visible');
reset role;
insert into public.expenses (id, amount, created_by) values ('88888888-8888-8888-8888-888888888888', 20, '00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select tests.ok(tests.affected($$delete from public.expenses where id = '88888888-8888-8888-8888-888888888888'$$) = 0,
  'employé : ne supprime pas le ticket d''un autre');
select tests.ok(tests.affected($$delete from public.expenses where id = '77777777-7777-7777-7777-777777777777'$$) = 1,
  'employé : supprime son propre ticket');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(tests.affected($$delete from public.expenses where id = '88888888-8888-8888-8888-888888888888'$$) = 1,
  'patron : supprime un ticket');
reset role;
insert into public.expenses (amount, created_by) values (30, '00000000-0000-0000-0000-00000000000a');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.visible('select * from public.expenses') = 0, 'non-membre : aucun ticket visible');
select tests.ok(tests.fails($$insert into public.expenses (amount) values (5)$$), 'non-membre : saisie refusée');
select tests.ok(tests.visible($$select * from storage.objects where bucket_id = 'receipts'$$) = 0, 'non-membre : aucune photo visible');
select tests.ok(tests.fails($$insert into storage.objects (bucket_id, name) values ('receipts', 'x.jpg')$$), 'non-membre : envoi de photo refusé');
reset role;
set local role anon;
select tests.ok(tests.visible('select * from public.expenses') = -1, 'visiteur (anon) : dépenses inaccessibles');
select tests.ok(tests.visible($$select * from storage.objects$$) = -1, 'visiteur (anon) : photos inaccessibles');
rollback;

------------------------------------------------------------------ planning et heures
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select tests.ok(not tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","move_date":"2027-01-14","move_time":"09:30"}')$$),
  'devis : heure du rendez-vous enregistrée');
select tests.ok((select move_time = '09:30' and move_end_time is null from public.quotes where id = '22222222-2222-2222-2222-222222222222'),
  'devis : heure lue, fin facultative');
select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","move_date":"2027-01-14"}');
select tests.ok((select move_time = '09:30' from public.quotes where id = '22222222-2222-2222-2222-222222222222'),
  'devis : une ancienne version de l''app n''efface pas l''heure');
select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","move_date":"2027-01-14","inventory":[{"id":"i1","name":"Armoire","quantity":2,"length":"200","width":"60","height":"220","description":"","fragile":false,"dismantle":true}]}');
select tests.ok((select inventory->0->>'name' = 'Armoire' and jsonb_array_length(inventory) = 1 from public.quotes where id = '22222222-2222-2222-2222-222222222222'),
  'devis : inventaire enregistré');
select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","move_date":"2027-01-14"}');
select tests.ok((select jsonb_array_length(inventory) = 1 from public.quotes where id = '22222222-2222-2222-2222-222222222222'),
  'devis : une ancienne version de l''app n''efface pas l''inventaire');
select tests.ok(tests.fails($$update public.quotes set inventory = '{}'::jsonb where id = '22222222-2222-2222-2222-222222222222'$$),
  'devis : l''inventaire est toujours une liste');
select tests.ok(not tests.fails($$insert into public.work_entries (id, work_date, employee_id, employee_name, start_time, end_time, break_minutes, quote_id)
  values ('99999999-9999-9999-9999-999999999999', '2027-01-14', 'e1', 'Marc', '08:00', '17:00', 60, '22222222-2222-2222-2222-222222222222')$$),
  'employé : saisie d''heures');
select tests.ok(tests.fails($$insert into public.work_entries (work_date, employee_id, employee_name, start_time, end_time, quote_id)
  values ('2027-01-14', 'e1', 'Marc', '13:00', '15:00', '22222222-2222-2222-2222-222222222222')$$),
  'heures : même personne, même devis, même jour refusée');
select tests.ok(not tests.fails($$insert into public.work_entries (work_date, employee_id, employee_name, start_time, end_time, quote_id)
  values ('2027-01-15', 'e1', 'Marc', '08:00', '12:00', '22222222-2222-2222-2222-222222222222')$$)
            and not tests.fails($$insert into public.work_entries (work_date, employee_id, employee_name, start_time, end_time, quote_id)
  values ('2027-01-14', 'e3', 'Léa', '08:00', '17:00', '22222222-2222-2222-2222-222222222222')$$)
            and not tests.fails($$insert into public.work_entries (work_date, employee_id, start_time, end_time) values ('2027-01-14', 'e1', '18:00', '19:00')$$),
  'heures : autre jour, autre personne ou sans devis acceptés');
select tests.ok(tests.fails($$update public.work_entries set work_date = '2027-01-14' where work_date = '2027-01-15' and employee_id = 'e1'$$),
  'heures : modification qui crée un doublon refusée');
select tests.ok(tests.fails($$insert into public.work_entries (work_date, employee_id, start_time, end_time) values ('2027-01-14', 'e1', '17:00', '08:00')$$),
  'heures : fin avant début refusée');
select tests.ok(tests.fails($$insert into public.work_entries (work_date, employee_id, start_time, end_time, break_minutes) values ('2027-01-14', 'e1', '08:00', '09:00', 60)$$),
  'heures : pause plus longue que la journée refusée');
reset role;
insert into public.work_entries (id, work_date, employee_id, start_time, end_time, created_by)
values ('99999999-9999-9999-9999-99999999999a', '2027-01-14', 'e2', '08:00', '12:00', '00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select tests.ok(tests.affected($$update public.work_entries set note = 'x' where id = '99999999-9999-9999-9999-99999999999a'$$) = 0
            and tests.affected($$delete from public.work_entries where id = '99999999-9999-9999-9999-99999999999a'$$) = 0,
  'employé : ne modifie ni ne supprime les heures saisies par un autre');
select tests.ok(tests.affected($$update public.work_entries set note = 'ok' where id = '99999999-9999-9999-9999-999999999999'$$) = 1,
  'employé : modifie ses propres saisies');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(tests.affected($$update public.work_entries set note = 'vu' where id = '99999999-9999-9999-9999-999999999999'$$) = 1
            and tests.affected($$delete from public.work_entries where id = '99999999-9999-9999-9999-999999999999'$$) = 1,
  'patron : corrige et supprime toutes les heures');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.visible('select * from public.work_entries') = 0, 'non-membre : aucune heure visible');
select tests.ok(tests.fails($$insert into public.work_entries (work_date, employee_id, start_time, end_time) values ('2027-01-14', 'e1', '08:00', '09:00')$$),
  'non-membre : saisie refusée');
reset role;
set local role anon;
select tests.ok(tests.visible('select * from public.work_entries') = -1, 'visiteur (anon) : heures inaccessibles');
rollback;

------------------------------------------------------------------ devis verrouillé par une facture payée
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","volume":"20 m3",
  "lines":[{"id":"66666666-6666-6666-6666-666666666666","description":"Déménageurs","quantity":2,"unit":"h","unit_price":100}]}');
insert into public.invoices (id, quote_id, client_id, snapshot)
values ('33333333-3333-3333-3333-33333333333a', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '{}');
select public.issue_invoice('33333333-3333-3333-3333-33333333333a', '{"totals":{"total":200}}', null, null);
select tests.ok(not tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","volume":"25 m3",
  "lines":[{"id":"66666666-6666-6666-6666-666666666666","description":"Déménageurs","quantity":2,"unit":"h","unit_price":100}]}')$$),
  'facture émise non payée : le devis reste modifiable');
select public.set_invoice_paid('33333333-3333-3333-3333-33333333333a', current_date, 'virement');
select tests.ok(public.quote_lock('22222222-2222-2222-2222-222222222222') like 'F-%', 'facture payée : devis verrouillé');
do $$ begin
  perform public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","volume":"31 m3"}');
  raise exception 'pas de refus';
exception when others then
  if sqlerrm not like 'Devis verrouillé%' then raise exception 'mauvais refus : %', sqlerrm; end if;
  raise notice 'ok — verrouillé : refus avec le bon message';
end $$;
select tests.ok(tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","volume":"30 m3",
  "lines":[{"id":"66666666-6666-6666-6666-666666666666","description":"Déménageurs","quantity":2,"unit":"h","unit_price":100}]}')$$),
  'verrouillé : modification du devis refusée');
select tests.ok(tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"envoye","volume":"25 m3",
  "lines":[{"id":"66666666-6666-6666-6666-666666666666","description":"Déménageurs","quantity":2,"unit":"h","unit_price":100}]}')$$),
  'verrouillé : rouvrir le devis refusé');
select tests.ok(tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","volume":"25 m3",
  "lines":[{"id":"66666666-6666-6666-6666-666666666666","description":"Déménageurs","quantity":3,"unit":"h","unit_price":100}]}')$$),
  'verrouillé : modification d''une ligne refusée');
select tests.ok(tests.fails($$update public.quote_lines set unit_price = 1 where id = '66666666-6666-6666-6666-666666666666'$$)
            and tests.fails($$delete from public.quote_lines where id = '66666666-6666-6666-6666-666666666666'$$)
            and tests.fails($$insert into public.quote_lines (quote_id, position, description) values ('22222222-2222-2222-2222-222222222222', 5, 'x')$$),
  'verrouillé : lignes ni modifiées, ni supprimées, ni ajoutées en direct');
select tests.ok(not tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","volume":"25 m3",
  "lines":[{"id":"66666666-6666-6666-6666-666666666666","description":"Déménageurs","quantity":2,"unit":"h","unit_price":100}]}')$$),
  'verrouillé : un enregistrement sans changement passe');
select tests.ok(not tests.fails($$insert into public.quote_events (quote_id, type, message) values ('22222222-2222-2222-2222-222222222222', 'note', 'ok')$$),
  'verrouillé : l''historique du devis reste alimenté');
-- annulation par un avoir : déverrouillé
insert into public.invoices (id, kind, credit_note_for, client_id, snapshot)
values ('55555555-5555-5555-5555-55555555555a', 'credit_note', '33333333-3333-3333-3333-33333333333a', '11111111-1111-1111-1111-111111111111', '{}');
select public.issue_invoice('55555555-5555-5555-5555-55555555555a', '{"totals":{"total":200}}', null, null);
select tests.ok(public.quote_lock('22222222-2222-2222-2222-222222222222') is null
            and not tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte","volume":"30 m3",
  "lines":[{"id":"66666666-6666-6666-6666-666666666666","description":"Déménageurs","quantity":3,"unit":"h","unit_price":100}]}')$$),
  'facture annulée par un avoir : le devis se modifie à nouveau');
reset role;
set local role anon;
select tests.ok(tests.fails($$select public.quote_lock('22222222-2222-2222-2222-222222222222')$$), 'visiteur (anon) : quote_lock inaccessible');
rollback;

------------------------------------------------------------------ notifications push
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select tests.ok(not tests.fails($$select public.save_push_subscription('https://push.example/abc', 'cle', 'auth', 'iPhone', true, false)$$),
  'employé : abonne son appareil');
select tests.ok((select quotes and not invoices and user_id = '00000000-0000-0000-0000-00000000000b' from public.push_subscriptions),
  'push : préférences et propriétaire enregistrés');
select tests.ok(tests.fails($$select public.save_push_subscription('http://push.example/x', 'cle', 'auth', '', true, true)$$),
  'push : adresse non https refusée');
select tests.ok(tests.fails($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('00000000-0000-0000-0000-00000000000a', 'https://push.example/autre', 'k', 'a')$$),
  'employé : ne peut pas abonner un autre compte');
select tests.ok(tests.visible('select * from public.push_log') = 0, 'push_log : invisible pour les membres');
select tests.ok(tests.fails($$insert into public.push_log (item_key) values ('x')$$), 'push_log : écriture refusée aux membres');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(tests.visible('select * from public.push_subscriptions') = 0, 'patron : ne voit pas les appareils des autres');
select tests.ok(tests.affected($$delete from public.push_subscriptions$$) = 0, 'patron : ne supprime pas les appareils des autres');
-- même appareil, autre compte : l'abonnement passe au compte connecté
select public.save_push_subscription('https://push.example/abc', 'cle2', 'auth2', 'iPhone', true, true);
select tests.ok(tests.visible('select * from public.push_subscriptions') = 1, 'push : appareil repris par le compte connecté');
select tests.ok(tests.affected($$update public.push_subscriptions set invoices = false$$) = 1
            and tests.affected($$delete from public.push_subscriptions$$) = 1, 'push : modifie et supprime son appareil');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.fails($$select public.save_push_subscription('https://push.example/nm', 'cle', 'auth', '', true, true)$$),
  'non-membre : abonnement refusé');
reset role;
set local role anon;
select tests.ok(tests.visible('select * from public.push_subscriptions') = -1 or tests.visible('select * from public.push_subscriptions') = 0,
  'visiteur (anon) : aucun abonnement visible');
select tests.ok(tests.fails($$select public.save_push_subscription('https://push.example/an', 'cle', 'auth', '', true, true)$$),
  'visiteur (anon) : abonnement refusé');
rollback;

------------------------------------------------------------------ demandes du site
insert into public.quote_requests (id, name, phone, data) values
  ('33333333-3333-3333-3333-333333333333', 'Mme Site', '079 000 00 00', '{"Prestation": "Déménagement"}');
begin;
set local role anon;
select tests.ok(tests.visible('select * from public.quote_requests') <= 0, 'visiteur (anon) : demandes illisibles');
select tests.ok(tests.fails($$insert into public.quote_requests (name) values ('pirate')$$), 'visiteur (anon) : pas d''insertion directe');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.visible('select * from public.quote_requests') = 0, 'non-membre : 0 demande');
select tests.ok(tests.affected($$update public.quote_requests set status = 'sans_suite'$$) = 0, 'non-membre : ne change pas le statut');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select tests.ok(tests.visible('select * from public.quote_requests') = 1, 'employé : voit les demandes');
select tests.ok(tests.fails($$insert into public.quote_requests (name) values ('x')$$), 'employé : pas d''insertion depuis l''app');
select tests.ok(tests.affected($$update public.quote_requests set status = 'devis', quote_id = '22222222-2222-2222-2222-222222222222'$$) = 1,
  'employé : lie la demande à un devis');
select tests.ok(tests.fails($$update public.quote_requests set name = 'autre'$$), 'employé : le contenu de la demande ne change pas');
select tests.ok(tests.fails($$update public.quote_requests set data = '{}'$$), 'employé : les champs envoyés ne changent pas');
select tests.ok(tests.fails($$update public.quote_requests set status = 'inconnu'$$), 'statut inconnu refusé');
select tests.ok(tests.affected($$delete from public.quote_requests$$) = 0, 'employé : ne supprime pas une demande');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(tests.affected($$delete from public.quote_requests$$) = 1, 'patron : supprime une demande');
rollback;

-- brouillon lié à une demande supprimé : la demande repasse « Nouvelle », sans devis
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select set_config('t.qid', (public.create_quote('{}'::jsonb)).id::text, true);
update public.quote_requests set status = 'devis', quote_id = current_setting('t.qid')::uuid;
select tests.ok(tests.affected(format($$delete from public.quotes where id = '%s'$$, current_setting('t.qid'))) = 1, 'employé : supprime le brouillon lié');
select tests.ok((select status = 'nouvelle' and quote_id is null from public.quote_requests), 'demande liée repassée « Nouvelle » après suppression du devis');
rollback;

------------------------------------------------------------------ liens de formulaire
begin;
set local role anon;
select tests.ok(tests.visible('select * from public.request_links') <= 0, 'visiteur (anon) : liens illisibles');
select tests.ok(tests.fails($$insert into public.request_links (name) values ('x')$$), 'visiteur (anon) : pas de lien');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.fails($$insert into public.request_links (name) values ('x')$$), 'non-membre : pas de lien');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select tests.ok(not tests.fails($$insert into public.request_links (name, phone) values ('M. Bouche', '079 222 33 44')$$), 'employé : crée un lien');
select tests.ok((select length(token) = 64 and created_by = '00000000-0000-0000-0000-00000000000b' and expires_at > now() + interval '47 hours' and expires_at <= now() + interval '48 hours'
  from public.request_links), 'lien : jeton de 64 caractères, auteur, valable 48 heures');
select tests.ok(tests.fails($$insert into public.request_links (name, used_at) values ('x', now())$$), 'employé : ne crée pas un lien déjà utilisé');
select tests.ok(tests.fails($$insert into public.request_links (name, expires_at) values ('x', now() + interval '3 days')$$), 'lien : 48 heures au plus');
select tests.ok(tests.fails($$update public.request_links set used_at = now()$$), 'employé : ne marque pas un lien comme utilisé');
select tests.ok(tests.affected($$delete from public.request_links$$) = 1, 'employé : retire un lien');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.visible('select * from public.request_links') = 0, 'non-membre : 0 lien');
rollback;

------------------------------------------------------------------ rouvrir un devis facturé
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte",
  "lines":[{"id":"66666666-6666-6666-6666-666666666666","description":"Déménageurs","quantity":2,"unit":"h","unit_price":100}]}');
insert into public.invoices (id, quote_id, client_id, snapshot)
values ('33333333-3333-3333-3333-33333333333b', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '{}');
select tests.ok(not tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"envoye"}')$$)
            and not tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"accepte"}')$$),
  'facture en brouillon : le devis se rouvre');
select public.issue_invoice('33333333-3333-3333-3333-33333333333b', '{"totals":{"total":200}}', null, null);
do $$ begin
  perform public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"envoye"}');
  raise exception 'pas de refus';
exception when others then
  if sqlerrm not like 'Devis facturé : la facture F-%' then raise exception 'mauvais refus : %', sqlerrm; end if;
  raise notice 'ok — facture émise non payée : réouverture refusée avec le bon message';
end $$;
select tests.ok((select status = 'accepte' from public.quotes where id = '22222222-2222-2222-2222-222222222222'),
  'devis resté accepté');
insert into public.invoices (id, kind, credit_note_for, quote_id, client_id, snapshot)
values ('55555555-5555-5555-5555-55555555555b', 'credit_note', '33333333-3333-3333-3333-33333333333b', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', '{}');
select public.issue_invoice('55555555-5555-5555-5555-55555555555b', '{"totals":{"total":200}}', null, null);
select tests.ok(not tests.fails($$select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"envoye"}')$$),
  'facture annulée par un avoir : le devis se rouvre');
select tests.ok((select status = 'envoye' from public.quotes where id = '22222222-2222-2222-2222-222222222222'),
  'devis rouvert (statut envoyé)');
select public.save_quote('{"id":"22222222-2222-2222-2222-222222222222","status":"annule"}');
select tests.ok(tests.fails($$delete from public.quotes where id = '22222222-2222-2222-2222-222222222222'$$),
  'devis annulé avec une facture : suppression refusée (factures gardées 10 ans)');

-- Documents des employés : patron seulement
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(not tests.fails($$insert into public.employee_documents (employee_id, kind, title, file_path) values ('e1', 'contrat', 'Contrat', 'e1/a.pdf')$$)
            and not tests.fails($$insert into storage.objects (bucket_id, name) values ('employee-docs', 'e1/a.pdf')$$),
  'patron : ajoute un document d''employé');
select tests.ok(tests.visible('select * from public.employee_documents') = 1
            and tests.visible($$select * from storage.objects where bucket_id = 'employee-docs'$$) = 1, 'patron : voit les documents');
select tests.ok(tests.fails($$insert into public.employee_documents (employee_id, kind, file_path) values ('e1', 'diplome', 'e1/b.pdf')$$),
  'document : type inconnu refusé');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select tests.ok(tests.visible('select * from public.employee_documents') = 0
            and tests.visible($$select * from storage.objects where bucket_id = 'employee-docs'$$) = 0, 'employé : ne voit aucun document');
select tests.ok(tests.fails($$insert into public.employee_documents (employee_id, file_path) values ('e1', 'e1/c.pdf')$$)
            and tests.fails($$insert into storage.objects (bucket_id, name) values ('employee-docs', 'e1/c.pdf')$$),
  'employé : ajout refusé');
select tests.ok(tests.affected('delete from public.employee_documents') = 0
            and tests.affected($$delete from storage.objects where bucket_id = 'employee-docs'$$) = 0, 'employé : suppression sans effet');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.visible('select * from public.employee_documents') = 0, 'non-membre : aucun document');
reset role;
set local role anon;
select tests.ok(tests.visible('select * from public.employee_documents') = -1, 'visiteur (anon) : documents inaccessibles');
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(tests.affected('delete from public.employee_documents') = 1
            and tests.affected($$delete from storage.objects where bucket_id = 'employee-docs'$$) = 1, 'patron : supprime un document');

-- Photos des demandes : membres en lecture, patron en suppression, aucun envoi depuis l'app
reset role;
insert into storage.objects (bucket_id, name) values ('request-photos', 'lien1/a.jpg'), ('request-photos', 'lien1/b.jpg');
insert into public.quote_requests (name, photos) values ('Photos', array['lien1/a.jpg', 'lien1/b.jpg']);
select tests.ok(tests.fails($$insert into public.quote_requests (name, photos) values ('Trop', array_fill('x'::text, array[13]))$$),
  'demande : 12 photos au plus');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select tests.ok(tests.visible($$select * from storage.objects where bucket_id = 'request-photos'$$) = 2
            and (select cardinality(photos) from public.quote_requests where name = 'Photos') = 2, 'employé : voit les photos d''une demande');
select tests.ok(tests.fails($$insert into storage.objects (bucket_id, name) values ('request-photos', 'lien1/c.jpg')$$),
  'employé : envoi de photo refusé (seule la fonction envoie)');
select tests.ok(tests.affected($$delete from storage.objects where bucket_id = 'request-photos'$$) = 0, 'employé : ne supprime pas les photos');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select tests.ok(tests.visible($$select * from storage.objects where bucket_id = 'request-photos'$$) = 0, 'non-membre : aucune photo de demande');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tests.ok(tests.fails($$insert into storage.objects (bucket_id, name) values ('request-photos', 'lien1/d.jpg')$$),
  'patron : envoi depuis l''app refusé aussi');
select tests.ok(tests.affected($$delete from storage.objects where bucket_id = 'request-photos'$$) = 2, 'patron : supprime les photos');
reset role;
set local role anon;
select tests.ok(tests.visible($$select * from storage.objects where bucket_id = 'request-photos'$$) = -1, 'visiteur (anon) : photos inaccessibles');
rollback;
