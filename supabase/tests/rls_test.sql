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
truncate public.quote_events, public.quote_lines, public.quote_photos, public.quotes, public.clients,
  public.members, public.counters restart identity cascade;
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
