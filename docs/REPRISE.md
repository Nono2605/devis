# Reprise du projet (état au 25.12.2026, v0.43.0)

Document de passage entre deux discussions avec Claude Code. À lire avec `docs/RESUME_APP.md` (résumé de toutes les
pages et règles), `PLAN.md` (plan et règles) et `README.md` (fonctionnalités détaillées, mise en route, tests).
Le prompt à coller dans une nouvelle discussion est dans `docs/PROMPT_NOUVEAU_CHAT.md`.

## Le projet

PWA « Devis Ginier & Co » pour Ginier & Co Sàrl (déménagement, transport, débarras, Genève). Devis, factures avec
QR-facture suisse, dépenses, planning, heures de l'équipe, notifications push, demandes du site.
Utilisée surtout sur iPhone (app ajoutée à l'écran d'accueil). Interface et échanges **en français**.

- Repo : `Nono2605/devis`. Tout le travail est sur la branche **`claude/determined-thompson-ls64vq`** (Vercel déploie
  depuis elle). Pas de pull request sauf demande.
- Stack : Vite + React 19 + TypeScript strict + Tailwind v4, vite-plugin-pwa, @react-pdf/renderer, swissqrbill,
  Supabase (Postgres + RLS, Edge Functions Deno, Storage), Vitest. Routage par hash (`src/router.ts`).
- Données : interface `DataStore` (`src/data/types.ts`), version Supabase (`src/data/supabase.ts`) et version démo
  locale (`src/data/local.ts`, quand Supabase n'est pas configuré).
- Le patron s'appelle Calvin (rôle `owner`) ; l'utilisateur qui pilote le développement gère la mise en place.
  Il n'a pas le projet sur son ordinateur : tout se fait dans le navigateur (Supabase, GitHub, Vercel).

## Où en sont les phases de PLAN.md

| Phase | État |
| --- | --- |
| 1. Supabase, connexion, clients, historique, import | ✅ fait |
| 2. Relances et tableau de bord | ✅ fait. Relance auto par e-mail retirée (v0.8.2) : remplacée par les notifications push |
| 3. Factures avec QR-facture | ✅ fait (référence RF ou QRR, avoirs, export CSV, une seule facture active par devis) |
| 4. Photos du devis et estimation IA du volume | ❌ pas commencé (table `quote_photos` prévue en base, aucun écran) |
| 5. Lien client et acceptation en ligne | ❌ pas commencé |
| 6. Demandes du site | 🟡 app et fonction `demande` en production, formulaire par lien en service ; reste à brancher le site (`site.js`). « Créer le devis » pré-remplit et enregistre un brouillon |
| 7. WhatsApp Business API | ⛔ ne pas commencer sans accord explicite |

Ajouts hors plan, faits : dépenses (photos des tickets, remboursements, marge), planning du mois et fichiers `.ics`,
heures de l'équipe (déduites du devis), export comptable (CSV + ZIP), menu latéral, nouveau devis par étapes,
fiches devis/facture lisibles avec « Modifier » par partie, verrou du devis après paiement, réouverture d'un devis
facturé par avoir, message WhatsApp à l'équipe (sans prix), notifications push du matin (devis à relancer, factures
en retard) et des nouvelles demandes, nouveau client créé seulement à l'enregistrement, adresses structurées (rue, NPA, ville, pays) dans les devis, clients,
factures (bulletin QR) et formulaire par lien ; moyen de paiement obligatoire, cartons libres, onglet Prestations,
suppression d'un devis annulé, heures sans doublon, onglet Employés avec documents (patron seulement), fiche de
devis compacte avec boutons Planning / + Dépense / + Heures, volume du devis en m³ seulement, photos facultatives
dans le formulaire envoyé par lien (stockage privé `request-photos`, vignettes dans la fiche de la demande), fiche de demande refaite (cartes Départ / Arrivée,
deux colonnes sur ordinateur, composant `src/components/RequestOverview.tsx`) et fiche de devis dans le même style (`src/components/Overview.tsx`
partagé : cartes de lieu, résumé), page Revenus (`#/revenus`, patron, `src/lib/revenue.ts`).

## Ce qui est installé en production

- Supabase (projet en UE) : toutes les migrations jusqu'à `20270103090000_quote_delete_cancelled.sql` (confirmée le 22.12.2026) et fonctions
  `notify` et `demande` à jour (version 61bbe5c1726d / 309a8680af64, JWT désactivé), confirmé par l'utilisateur le
  22.12.2026 avec « Vérifier l'installation » ; secrets VAPID + `CRON_SECRET`, tâche pg_cron « notifications-matin ».
  Notifications reçues sur l'iPhone.
- Vercel : variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` seulement.

## Reste à faire par l'utilisateur

Pour savoir où on en est : coller `supabase/verifier_installation.sql` (lecture seule) dans SQL Editor : une ligne par
migration, « ✓ fait » ou « ✗ à lancer ». La carte « Vérifier l'installation » de l'app a été retirée à la demande
de l'utilisateur ; les fonctions répondent toujours à un GET avec leur version.
À chaque nouvelle migration, ajouter sa ligne dans ce script.

1. Vider les données de test avant la première vraie facture (commande SQL `truncate …` donnée en discussion ;
   ensuite plus jamais : factures à garder 10 ans). Photos des tickets : Storage → `receipts`.
2. Demandes (`docs/site-formulaire.md`) : l'extrait dans `site.js` du site (avec le client). Ensuite retirer le
   bandeau « À venir » de `src/pages/RequestList.tsx`.
3. À lancer : `20270107090000_quote_inventory.sql` (inventaire des objets des devis ; sans elle, l'inventaire n'est pas
   enregistré) **et redéployer la fonction `demande`** (inventaire du formulaire client).
   À lancer : `20270106090000_request_photos.sql` (photos du formulaire par lien) **et redéployer la fonction
   `demande`** (coller `supabase/dashboard/demande.ts`, JWT désactivé) : sans la migration, les demandes passent mais
   les photos ne peuvent pas être envoyées.
   À lancer : `20270105090000_employee_documents.sql` (documents des employés, patron seulement).
   À lancer : `20270104090000_work_entries_no_duplicate.sql` (heures : pas deux saisies pour la même personne, le même devis et le même jour).
   Après chaque nouvelle migration : la coller dans Supabase, puis contrôler avec `supabase/verifier_installation.sql`.
4. Supabase en offre Pro pour l'usage réel (sauvegardes, pas de mise en pause).

## Règles à respecter (extrait de PLAN.md et des échanges)

- Demander avant toute action destructive (données, colonnes, `git push --force`, schéma d'une base remplie).
- Migrations dans `supabase/migrations/`, une par changement, horodatées, relançables ; puis `npm run db:bundle`.
- Aucune clé secrète dans le front ; jamais la clé service_role ni la connexion Postgres directe dans Vercel ;
  ne jamais demander de secret dans la discussion.
- RLS sur toutes les tables, testée (`supabase/tests/rls_test.sql`).
- Mobile d'abord : cibles 44 px, champs 16 px, safe-area.
- TypeScript strict ; `npm run build` doit passer.
- Ne pas inventer de tarifs, de textes légaux ni de coordonnées.
- Factures émises immuables, jamais supprimées, corrigées par avoir.
- Pas d'e-mail automatique : l'utilisateur veut seulement des notifications sur l'iPhone.
- Petits commits (`feat:`, `fix:`, `chore:`, `docs:`), README à jour, version dans `package.json`.
- Les Edge Functions se déploient en collant un fichier généré (`npm run push:bundle` → `supabase/dashboard/*.ts`)
  dans l'éditeur Supabase ; un test vérifie que ces fichiers sont à jour.

## Tests

```bash
npm test                 # Vitest
npm run build
npm run test:db          # migrations + RLS (PostgreSQL local)
npm run test:api         # couche Supabase via PostgREST
npm run test:notify      # Edge Function notify (Deno)
npm run test:demande     # Edge Function demande (Deno)
```

## Idées en attente

- Phase 4 (photos + estimation IA) et phase 5 (lien client) : à proposer à l'utilisateur.
- Questions sans réponse : garder « Annuler le paiement » sur une facture payée ? « pour le partage des devis /
  factures en PDF » (demande incomplète).
- La carte « Mise en route du serveur » (notifications) est cachée : `SHOW_PUSH_SETUP` dans `src/pages/Settings.tsx`.
