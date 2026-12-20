-- Données de DÉVELOPPEMENT, chargées par `supabase db reset` (base locale uniquement).
-- Jamais utilisé en production : `supabase db push` n'exécute pas ce fichier.
--
-- Comptes :
--   patron@ginier.local  / ginier-dev   (owner)
--   employe@ginier.local / ginier-dev   (staff)

-- 1. Utilisateurs (même structure que ceux créés par Supabase Auth)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('ginier-dev', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from (values
  ('d0000000-0000-4000-8000-00000000000a'::uuid, 'patron@ginier.local'),
  ('d0000000-0000-4000-8000-00000000000b'::uuid, 'employe@ginier.local')
) as u (id, email)
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from auth.users u
where u.email in ('patron@ginier.local', 'employe@ginier.local')
  and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');

insert into public.members (user_id, role, name) values
  ('d0000000-0000-4000-8000-00000000000a', 'owner', 'Patron (test)'),
  ('d0000000-0000-4000-8000-00000000000b', 'staff', 'Employé test')
on conflict (user_id) do nothing;

-- 2. Paramètres de démonstration (coordonnées fictives)
update public.settings set data = jsonb_build_object(
  'company', jsonb_build_object(
    'name', 'Ginier & Co Sàrl (DEV)', 'address', 'Adresse de test, 1200 Genève',
    'phone', '022 000 00 00', 'email', 'dev@ginier.local', 'website', 'ginier-co.ch', 'ide', ''),
  'reminderDays', 5,
  'catalog', jsonb_build_array(
    jsonb_build_object('id', 'c1', 'description', 'Déménageur (exemple)', 'unit', 'h', 'unitPrice', 0),
    jsonb_build_object('id', 'c2', 'description', 'Camion (exemple)', 'unit', 'forfait', 'unitPrice', 0))
) where id = 1;

-- 3. Clients et devis d'exemple (montants fictifs), dans tous les états utiles
insert into public.clients (id, name, phone, email, address, created_by) values
  ('c0000000-0000-4000-8000-000000000001', 'Mme Dupont (test)', '079 123 45 67', 'dupont@example.com', 'Rue de Test 1, 1204 Genève', 'd0000000-0000-4000-8000-00000000000a'),
  ('c0000000-0000-4000-8000-000000000002', 'M. Favre (test)', '078 222 33 44', '', '', 'd0000000-0000-4000-8000-00000000000a'),
  ('c0000000-0000-4000-8000-000000000003', 'Famille Rossi (test)', '076 555 66 77', 'rossi@example.com', 'Chemin de Test 5, 1227 Carouge', 'd0000000-0000-4000-8000-00000000000b')
on conflict (id) do nothing;

with y as (select extract(year from now() at time zone 'Europe/Zurich')::int as y)
insert into public.quotes (id, number, client_id, status, origin_address, origin_floor, origin_elevator,
  dest_address, dest_floor, dest_elevator, move_date, volume, total_ht, total, valid_until,
  sent_at, accepted_at, refused_at, created_at, created_by)
select q.id, format('D-%s-%s', y.y, q.n), q.client_id, q.status, q.o, q.of, q.oe, q.d, q.df, q.de,
  (current_date + q.move_in)::date, q.vol, q.total, q.total, current_date + 30,
  case when q.sent_days is null then null else now() - make_interval(days => q.sent_days) end,
  case when q.status = 'accepte' then now() - interval '2 days' end,
  case when q.status = 'refuse' then now() - interval '3 days' end,
  now() - make_interval(days => coalesce(q.sent_days, 0) + 1), 'd0000000-0000-4000-8000-00000000000a'
from y, (values
  ('e0000000-0000-4000-8000-000000000001'::uuid, '001', 'c0000000-0000-4000-8000-000000000001'::uuid, 'envoye',  'Rue A 1, Genève', '3', false, 'Rue B 2, Lancy', 'rez', false, 25, '25 m³', 1850.00, 9),
  ('e0000000-0000-4000-8000-000000000002'::uuid, '002', 'c0000000-0000-4000-8000-000000000002'::uuid, 'relance', 'Rue C 3, Meyrin', '1', true, 'Rue D 4, Nyon', '2', true, 40, '15 m³', 920.00, 15),
  ('e0000000-0000-4000-8000-000000000003'::uuid, '003', 'c0000000-0000-4000-8000-000000000003'::uuid, 'accepte', 'Rue E 5, Carouge', '4', false, 'Rue F 6, Lausanne', '1', true, 12, '35 m³', 2400.00, 12),
  ('e0000000-0000-4000-8000-000000000004'::uuid, '004', 'c0000000-0000-4000-8000-000000000002'::uuid, 'refuse',  'Rue G 7, Vernier', '2', false, 'Rue H 8, Genève', '5', true, 20, '10 m³', 700.00, 20),
  ('e0000000-0000-4000-8000-000000000005'::uuid, '005', 'c0000000-0000-4000-8000-000000000001'::uuid, 'brouillon', 'Rue I 9, Genève', '', false, '', '', false, 60, '', 0.00, null)
) as q (id, n, client_id, status, o, of, oe, d, df, de, move_in, vol, total, sent_days)
on conflict (id) do nothing;

insert into public.quote_lines (quote_id, position, description, quantity, unit, unit_price)
select q.id, 0, 'Forfait déménagement (exemple)', 1, 'forfait', q.total
from public.quotes q
where q.id::text like 'e0000000-%' and q.total > 0
  and not exists (select 1 from public.quote_lines l where l.quote_id = q.id);

insert into public.quote_events (quote_id, type, channel, message, created_at, created_by)
select q.id, e.type, e.channel, e.message, q.created_at + e.offs, 'd0000000-0000-4000-8000-00000000000a'
from public.quotes q
join (values
  ('created', null, null, interval '0'),
  ('sent', 'whatsapp', 'Bonjour, voici votre devis (exemple).', interval '1 day')
) as e (type, channel, message, offs) on e.type = 'created' or q.sent_at is not null
where q.id::text like 'e0000000-%'
  and not exists (select 1 from public.quote_events x where x.quote_id = q.id);

insert into public.quote_events (quote_id, type, channel, message, created_at, created_by)
select 'e0000000-0000-4000-8000-000000000002', 'reminder', 'email', 'Relance (exemple).', now() - interval '8 days', 'd0000000-0000-4000-8000-00000000000b'
where not exists (select 1 from public.quote_events where quote_id = 'e0000000-0000-4000-8000-000000000002' and type = 'reminder');
insert into public.quote_events (quote_id, type, created_at, created_by)
select q.id, case q.status when 'accepte' then 'accepted' else 'refused' end,
  coalesce(q.accepted_at, q.refused_at), 'd0000000-0000-4000-8000-00000000000a'
from public.quotes q
where q.status in ('accepte', 'refuse') and q.id::text like 'e0000000-%'
  and not exists (select 1 from public.quote_events x where x.quote_id = q.id and x.type in ('accepted', 'refused'));

-- 4. La numérotation reprend après les devis d'exemple
insert into public.counters (key, year, value)
values ('quote', extract(year from now() at time zone 'Europe/Zurich')::int, 5)
on conflict (key) do update set year = excluded.year, value = greatest(public.counters.value, excluded.value);
