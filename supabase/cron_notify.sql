-- Notifications push du matin. À lancer dans Supabase → SQL Editor, APRÈS avoir déployé la fonction
-- « notify » et enregistré ses secrets (voir README, « Notifications »). Relançable sans erreur.
-- Remplacer les DEUX valeurs ci-dessous, en gardant les guillemets simples et SANS les chevrons < > :
--   VOTRE_REF   = référence du projet (dans l'adresse https://VOTRE_REF.supabase.co)
--   COLLER_ICI  = la même valeur que le secret CRON_SECRET (Edge Functions → Secrets)

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Adresse et secret gardés dans le coffre (Vault), pas en clair dans la tâche
do $$
declare
  v_url text := 'https://VOTRE_REF.supabase.co/functions/v1/notify';
  v_secret text := trim('COLLER_ICI');
  v_id uuid;
begin
  if v_url like '%VOTRE_REF%' or v_url like '%<%' then
    raise exception 'Remplacez VOTRE_REF par la référence du projet (sans < >).';
  end if;
  if v_secret = 'COLLER_ICI' or v_secret like '<%' or length(v_secret) < 20 then
    raise exception 'Remplacez COLLER_ICI par la valeur de CRON_SECRET (sans < >).';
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

-- Contrôle sans rien envoyer (puis, 5 s plus tard : select status_code, content from net._http_response order by created desc limit 1;)
-- select net.http_post(
--   url := (select decrypted_secret from vault.decrypted_secrets where name = 'notify_url') || '?dry=1',
--   headers := jsonb_build_object('Content-Type', 'application/json',
--     'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_secret')),
--   body := '{}'::jsonb);
-- Vérifier les derniers appels : select * from net._http_response order by created desc limit 5;
-- Pour arrêter : select cron.unschedule('notifications-matin');
