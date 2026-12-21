-- Notifications push (Web Push) : abonnements par appareil et journal des envois.
-- Relançable sans erreur.

-- Un abonnement = un appareil (iPhone, ordinateur…) d'un membre connecté.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text not null default '',
  -- ce que l'appareil veut recevoir
  quotes boolean not null default true,
  invoices boolean not null default true,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Chaque membre ne voit et ne gère que ses propres appareils.
drop policy if exists push_select on public.push_subscriptions;
create policy push_select on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid() and public.is_member());
drop policy if exists push_insert on public.push_subscriptions;
create policy push_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid() and public.is_member());
drop policy if exists push_update on public.push_subscriptions;
create policy push_update on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid() and public.is_member()) with check (user_id = auth.uid() and public.is_member());
drop policy if exists push_delete on public.push_subscriptions;
create policy push_delete on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

-- Enregistre l'abonnement de cet appareil pour l'utilisateur connecté.
-- Si l'appareil était abonné sous un autre compte (changement d'utilisateur), il passe au compte actuel.
create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_device text, p_quotes boolean, p_invoices boolean
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not public.is_member() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if coalesce(p_endpoint, '') !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Abonnement invalide' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device, quotes, invoices)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(p_device, ''), 120),
          coalesce(p_quotes, true), coalesce(p_invoices, true))
  on conflict (endpoint) do update set
    user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    device = excluded.device, quotes = excluded.quotes, invoices = excluded.invoices
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.save_push_subscription(text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text, boolean, boolean) to authenticated;

-- Journal : quand chaque devis / facture a été signalé pour la dernière fois,
-- pour ne pas renvoyer la même notification chaque matin.
-- Lu et écrit seulement par l'Edge Function « notify » (service_role) : aucune règle d'accès.
create table if not exists public.push_log (
  item_key text primary key,
  notified_at timestamptz not null default now()
);
alter table public.push_log enable row level security;
