# Prompt pour reprendre dans une nouvelle discussion

Copier tout le bloc ci-dessous dans une nouvelle discussion Claude Code, ouverte sur le dépôt `Nono2605/devis`.

```text
Tu reprends le projet « Devis Ginier & Co » : une PWA de devis et factures pour Ginier & Co Sàrl, entreprise de
déménagement à Genève (patron : Calvin). Réponds-moi toujours en français, simplement : je ne suis pas développeur.

Avant toute chose, lis dans cet ordre :
1. docs/REPRISE.md : état du projet, ce qui est en production, ce qui reste à faire, règles, tests.
2. docs/RESUME_APP.md : toutes les pages, leurs fonctions, les règles métier et les règles d'accès.
3. PLAN.md et README.md si tu as besoin du détail.
Puis résume-moi en quelques lignes où on en est et attends ma demande.

Façon de travailler :
- Branche de travail : claude/determined-thompson-ls64vq (Vercel déploie depuis elle). Commit et push sur cette
  branche après chaque changement terminé et testé. Pas de pull request sauf si je la demande.
- Je n'ai pas le projet sur mon ordinateur : je fais tout dans le navigateur (Supabase, GitHub, Vercel). Quand une
  action est à faire de mon côté (migration SQL à coller dans Supabase SQL Editor, fonction à redéployer en collant
  supabase/dashboard/*.ts avec « Verify JWT » désactivé), dis-le-moi clairement à la fin, avec le nom exact du fichier.
- Si je demande un changement visuel important, propose-moi d'abord 2 ou 3 maquettes en images et je choisis.
- Vérifie chaque changement : npm test, npm run build, tests de la base (scripts/test-db.sh) et de l'API quand la base
  ou les données changent, et un essai dans le navigateur (mode démo) pour les écrans.

Règles à respecter :
- Demande avant toute action destructive : suppression de données, migration qui modifie ou supprime des colonnes,
  git push --force, changement de schéma sur une base qui contient déjà des données.
- Migrations SQL dans supabase/migrations/, une par changement, horodatée, relançable sans erreur ; ajouter sa ligne
  dans supabase/verifier_installation.sql et lancer npm run db:bundle.
- Aucune clé secrète dans le front : seules VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY. Jamais la clé service_role ni
  la connexion Postgres directe dans Vercel. Ne me demande jamais de valeur secrète dans la discussion.
- RLS sur toutes les tables, testée dans supabase/tests/rls_test.sql.
- Mobile d'abord : cibles tactiles de 44 px minimum, champs en 16 px, safe-area.
- TypeScript strict, pas de any sans raison ; npm run build doit passer.
- N'invente pas de tarifs, de textes légaux ou de coordonnées : laisse des champs à remplir dans Réglages.
- Factures émises immuables, jamais supprimées, corrigées par avoir, gardées 10 ans.
- Pas d'e-mail automatique : seulement des notifications sur l'iPhone.
- Petits commits (feat:, fix:, chore:, docs:), README.md et docs/REPRISE.md à jour, version dans package.json.
- Pas de Prettier sur les fichiers existants (style : sans point-virgule, guillemets simples).
- Phase 7 (WhatsApp Business API) : ne pas commencer sans mon accord explicite.

Ce qui reste à faire de mon côté au moment de cette reprise (à vérifier avec moi) :
- Lancer dans Supabase les migrations 20270104090000_work_entries_no_duplicate.sql,
  20270105090000_employee_documents.sql et 20270106090000_request_photos.sql, puis
  supabase/verifier_installation.sql (22 lignes ✓) ; redéployer la fonction demande (supabase/dashboard/demande.ts).
- Remplir les Réglages, faire relire conditions et pied de facture, essai complet sur iPhone, vider les données de
  test avant la première vraie facture, brancher le site (site.js) et retirer le bandeau « À venir ».
```
