-- À lancer UNE FOIS dans Supabase → SQL Editor, après avoir créé l'utilisateur du patron
-- (Authentication → Users → Add user → e-mail + mot de passe, « Auto Confirm User » coché).
-- Remplacer l'e-mail et le nom ci-dessous.
insert into public.members (user_id, role, name)
select id, 'owner', 'Votre nom'
from auth.users
where email = 'patron@exemple.ch'
on conflict (user_id) do update set role = 'owner', name = excluded.name;

-- Plus tard, pour un employé (après l'avoir créé dans Authentication → Users) :
-- insert into public.members (user_id, role, name)
-- select id, 'staff', 'Prénom' from auth.users where email = 'employe@exemple.ch'
-- on conflict (user_id) do nothing;
