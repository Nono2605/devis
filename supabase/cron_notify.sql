-- Notifications push du matin. À lancer dans Supabase → SQL Editor, APRÈS avoir déployé la fonction
-- « notify » et enregistré ses secrets (voir README, « Notifications »). Relançable sans erreur.
-- Remplacer les DEUX valeurs ci-dessous : <ref> = référence du projet, <CRON_SECRET> = le même que le secret CRON_SECRET.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Adresse et secret gardés dans le coffre (Vault), pas en clair dans la tâche
do $$
declare
  v_url text := 'https://<ref>.supabase.co/functions/v1/notify';
  v_secret text := '<CRON_SECRET>';
  v_id uuid;
begin
  if v_url like '%<ref>%' or v_secret like '<%' then
    raise exception 'Remplacez <ref> et <CRON_SECRET> avant de lancer ce script.';
  end if;
  select id into v_id from vault.secrets where name = 'notify_url';
  if v_id is null then perform vault.create_secret(v_url, 'notify_url'); else perform vault.update_secret(v_id, v_url); end if;
  select id into v_id from vault.secrets where name = 'notify_secret';
  if v_id is null then perform vault.create_secret(v_secret, 'notify_secret'); else perform vault.update_secret(v_id, v_secret); end if;
end $$;

-- Chaque jour à 6 h 47 UTC (7 h 47 en hiver, 8 h 47 en été à Genève). Même nom = tâche remplacée.
select cron.schedule(
  'notifications-matin',
  '47 6 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'notify_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Vérifier les derniers appels : select * from net._http_response order by created desc limit 5;
-- Pour arrêter : select cron.unschedule('notifications-matin');
