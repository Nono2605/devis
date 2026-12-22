# Reprise du projet (état au 21.12.2026, v0.11.0)

Document de passage entre deux discussions avec Claude Code. À lire avec `PLAN.md` (plan et règles) et `README.md`
(fonctionnalités détaillées, mise en route, tests).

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
| 6. Demandes du site | 🟡 app prête (v0.10.0), plus formulaire envoyé par lien (v0.11.0, sans le site) ; reste à installer côté Supabase et à brancher le site (voir plus bas). Choix fait : une **demande** à traiter (pas de devis brouillon automatique), « Créer le devis » pré-remplit l'assistant |
| 7. WhatsApp Business API | ⛔ ne pas commencer sans accord explicite |

Ajouts hors plan, faits : dépenses (photos des tickets, remboursements, marge), planning du mois et fichiers `.ics`,
heures de l'équipe (déduites du devis), export comptable (CSV + ZIP), menu latéral, nouveau devis par étapes,
fiches devis/facture lisibles avec « Modifier » par partie, verrou du devis après paiement, réouverture d'un devis
facturé par avoir, message WhatsApp à l'équipe (sans prix), notifications push du matin (devis à relancer, factures
en retard) et des nouvelles demandes, nouveau client créé seulement à l'enregistrement, adresses structurées (rue, NPA, ville, pays) dans les devis, clients,
factures (bulletin QR) et formulaire par lien.

## Ce qui est installé en production

- Supabase (projet en UE) : migrations jusqu'à `20261227090000_reopen_guard.sql`, plus `20261228090000_requests.sql`,
  `20261229090000_request_links.sql` et `20261231100000_request_quote_delete.sql` (confirmées) ; fonction `notify`
  (JWT désactivé), fonction `demande` (version d'avant les cartons modifiables), secrets VAPID + `CRON_SECRET`,
  tâche pg_cron « notifications-matin ». Notifications reçues sur l'iPhone.
- Vercel : variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` seulement.

## Reste à faire par l'utilisateur

Pour savoir où on en est : app → Réglages → Sauvegarde → « Vérifier l'installation ». « Vérifier les fonctions »
compare la version de `notify` et `demande` déployées avec celle de `supabase/dashboard/*.ts` (empreinte du code,
`src/lib/functionVersions.ts`, régénérée par `npm run push:bundle`). « Copier le script de vérification » donne
`supabase/verifier_installation.sql` (lecture seule) : une ligne par migration, « ✓ fait » ou « ✗ à lancer ».
À chaque nouvelle migration, ajouter sa ligne dans ce script.

1. Vider les données de test avant la première vraie facture (commande SQL `truncate …` donnée en discussion ;
   ensuite plus jamais : factures à garder 10 ans). Photos des tickets : Storage → `receipts`.
2. Demandes (`docs/site-formulaire.md`) : redéployer la fonction `demande` (fichier `supabase/dashboard/demande.ts`,
   JWT désactivé) pour que le formulaire reçoive les cartons des Réglages, tailles ajoutées comprises (sans redéploiement, le formulaire ne montre que S, M, L) ; puis l'extrait dans `site.js` du site
   (avec le client). Ensuite retirer le bandeau « À venir » de `src/pages/RequestList.tsx`.
3. Non confirmées : `20261230090000_structured_address.sql` (adresses : sans elle, NPA, ville et pays ne sont pas
   enregistrés), `20261231090000_request_links_48h.sql` (liens de 48 h ; sans elle, 30 jours) et
   `20270101090000_invoice_payment_method.sql` (moyen de paiement des factures ; sans elle, paiement enregistré sans le moyen).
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
- Question restée sans réponse : « pour le partage des devis / factures en PDF » (demande incomplète de l'utilisateur).
