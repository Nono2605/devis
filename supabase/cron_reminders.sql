-- Relance automatique quotidienne (facultatif). À lancer UNE FOIS dans Supabase → SQL Editor,
-- après avoir déployé la fonction « reminders » et défini ses secrets (voir README).
-- Remplacer <ref> par la référence du projet et <CRON_SECRET> par la même valeur que le secret CRON_SECRET.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Adresse et secret gardés dans le coffre (Vault), pas en clair dans la tâche
select vault.create_secret('https://<ref>.supabase.co/functions/v1/reminders', 'reminders_url');
select vault.create_secret('<CRON_SECRET>', 'reminders_secret');

-- Chaque jour à 7 h 17 UTC (8 h 17 en hiver, 9 h 17 en été à Genève)
select cron.schedule(
  'relances-auto',
  '17 7 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Pour arrêter : select cron.unschedule('relances-auto');
