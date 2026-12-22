-- Heures : une seule saisie par personne, par devis et par jour (un déménagement sur deux jours garde une saisie par jour).
-- Trigger plutôt qu'index unique : les doublons déjà saisis restent (aucune donnée modifiée ni supprimée) ;
-- seules les nouvelles saisies et les modifications sont contrôlées. Sans devis lié : pas de contrôle. Relançable.

create or replace function public.guard_work_entry_duplicate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.quote_id is null then
    return new;
  end if;
  -- deux enregistrements simultanés pour la même personne, le même devis et le même jour : l'un attend l'autre
  perform pg_advisory_xact_lock(hashtext('work:' || new.employee_id || ':' || new.quote_id || ':' || new.work_date));
  if exists (
    select 1 from public.work_entries w
     where w.employee_id = new.employee_id and w.quote_id = new.quote_id and w.work_date = new.work_date and w.id <> new.id
  ) then
    raise exception 'Heures déjà saisies pour % sur ce devis ce jour-là : modifiez la saisie existante au lieu d’en ajouter une.',
      coalesce(nullif(new.employee_name, ''), 'cette personne') using errcode = '23505';
  end if;
  return new;
end $$;
revoke execute on function public.guard_work_entry_duplicate() from public, anon, authenticated;

drop trigger if exists work_entries_no_duplicate on public.work_entries;
create trigger work_entries_no_duplicate before insert or update of employee_id, quote_id, work_date on public.work_entries
  for each row execute function public.guard_work_entry_duplicate();
