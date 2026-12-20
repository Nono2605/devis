# Devis Ginier & Co

Web app installable (PWA) pour créer, envoyer et suivre les devis de **Ginier & Co Sàrl**
(déménagement, transport, débarras — Genève et Suisse romande).

Le plan de développement complet, par phases, est dans [`PLAN.md`](PLAN.md).

## État actuel (phases 0 à 2)

- **Connexion** par e-mail et mot de passe (inscription désactivée côté Supabase), session persistante. Accès réservé aux membres (`members` : rôle `owner` ou `staff`).
- **Données dans Supabase** (Postgres) : clients, devis, lignes et historique, synchronisés entre l'iPhone et l'ordinateur. L'app recharge les données quand on y revient.
- **Clients** : une fiche par client. Dans un devis, recherche par nom, téléphone ou e-mail pour reprendre un client existant ou en créer un. Page `#/clients` et fiche client avec ses devis et son historique.
- **Devis** : client, départ et arrivée (adresse, étage, ascenseur), date, volume, lignes (avec catalogue), rabais, TVA optionnelle, validité, remarques. Enregistrement automatique, avec un message clair si la sauvegarde échoue (la saisie reste à l'écran).
- **Montants** en CHF, tous arrondis à 0.05 (lignes, sous-total, rabais, TVA, total).
- **PDF** aux couleurs de Ginier. Envoi par partage natif, WhatsApp (`wa.me`) ou e-mail, avec message préparé.
- **Statuts et historique** : brouillon / envoyé / relancé / accepté / refusé / annulé. Chaque action (création, modification, envoi, relance…) est enregistrée avec la personne, le canal et le message. L'historique n'est ni modifiable ni supprimable.
- **Numérotation** `D-AAAA-NNN` attribuée par la base (atomique, repart à 1 chaque année).
- **Tableau de bord** (accueil) : devis en attente (nombre et CHF), taux d'acceptation sur 30 et 90 jours (acceptés / envoyés), chiffre accepté du mois, liste « À relancer » avec un bouton qui ouvre directement la relance préparée. Badge sur l'onglet Accueil.
- **Relances** : message préparé et modifiable, par WhatsApp, e-mail ou partage du PDF, enregistré dans l'historique. Nombre de relances visible partout. Option « Ne plus relancer » par devis.
- **Relance automatique par e-mail** (désactivée par défaut) : chaque matin, une Edge Function envoie la relance aux devis cochés « Relance automatique », après N jours sans réponse, 2 fois au maximum. Jamais sans e-mail du client ni après la date de validité, et jamais par WhatsApp.
- **Paramètres** (modifiables par le patron seulement) : entreprise, logo, TVA, délais, catalogue, messages, conditions. Export et import JSON (l'import accepte aussi les fichiers de l'ancienne version).

Sans Supabase configuré, `npm run dev` démarre en **mode démo** (données dans le navigateur, bandeau jaune).
En production, l'app refuse de démarrer sans les variables Supabase.

## Développement

Prérequis : Node 20 ou plus récent.

```bash
npm install
cp .env.example .env.local   # facultatif : sans ce fichier, mode démo
npm run dev                  # http://localhost:5173
npm test                     # tests unitaires (Vitest)
npm run build                # vérification TypeScript + build de production
```

Tests de la base (sur un PostgreSQL **local**, jamais sur Supabase) :

```bash
npm run test:db    # migrations (2 passages) + RLS, numérotation, règles métier
npm run test:api   # couche Supabase de l'app via PostgREST local (binaire postgrest requis)
npm run test:functions  # Edge Function « reminders » (Deno + PostgREST + faux Resend)
```

Vérification de la RLS sur le **vrai** projet (clé anon, sans session : rien ne doit être lisible) :

```bash
npm run check:rls
```

### Structure

```
supabase/
  migrations/     schéma, RLS, fonctions SQL (relançables sans erreur)
  functions/      Edge Functions (Deno) : reminders + règles partagées (_shared)
  setup_owner.sql ajout du patron dans members (à lancer une fois)
  cron_reminders.sql tâche quotidienne de relance auto (facultatif)
  tests/          simulation Supabase + tests RLS pour PostgreSQL local
src/
  data/       couche de données : interface commune, version Supabase, version démo,
              connexion, import, hooks React
  lib/        logique pure testée : formats CHF/dates, totaux, TVA, arrondi 0.05,
              numérotation, messages, téléphones wa.me, relances
  pages/      écrans : connexion, devis, éditeur, clients, fiche client, paramètres
  components/ composants d'interface
  pdf/        document PDF du devis
scripts/icons.mjs   régénère les icônes PNG à partir de public/mascotte.svg
```

### Mascotte et icônes

`public/mascotte.svg` est une **mascotte provisoire** (carton souriant). Pour mettre la vraie :
remplacez `public/mascotte.svg`, puis régénérez les PNG (icônes PWA, icône iPhone, logo par défaut du PDF) :

```bash
node scripts/icons.mjs
```

Le script a besoin de Playwright et de Chromium. Vous pouvez aussi remplacer directement
`public/pwa-192.png`, `public/pwa-512.png`, `public/apple-touch-icon.png` et `src/assets/mascotte.png`.
Un logo spécifique au PDF peut aussi être choisi dans Paramètres.

## Déploiement

### 1. Supabase

1. Créer un projet en **région UE** (Francfort ou Zurich si proposé).
2. Lancer les migrations de `supabase/migrations/`, dans l'ordre :
   - avec la CLI : `supabase link --project-ref <ref>` puis `supabase db push` ;
   - ou en copiant chaque fichier dans **SQL Editor** → Run.

   Elles peuvent être relancées sans erreur. Si une ancienne table `quotes(data jsonb)` existe, elle est
   **renommée** `quotes_legacy` (rien n'est supprimé).
3. **Authentication → Sign In / Providers → Email** : désactiver « Allow new users to sign up ».
4. **Authentication → Users → Add user** : créer le compte du patron (cocher « Auto Confirm User »).
5. Dans **SQL Editor**, lancer `supabase/setup_owner.sql` après avoir remplacé l'e-mail et le nom.
6. Vérifier : `npm run check:rls` (avec `.env.local` rempli).

L'offre gratuite suffit pour tester. Pour l'usage réel, il faut l'offre Pro : un projet gratuit est mis
en pause après une semaine sans activité et n'a pas de sauvegarde automatique. En attendant, exportez régulièrement (Paramètres → Exporter).

### 1 bis. Relance automatique par e-mail (facultatif)

À faire seulement si vous voulez les relances automatiques. Sinon, les relances manuelles suffisent.

1. Créer un compte [Resend](https://resend.com), y **vérifier le domaine** d'envoi (par exemple `ginier-co.ch`, enregistrements DNS chez Infomaniak) et créer une clé API.
2. Déployer la fonction (Supabase CLI) :

   ```bash
   supabase functions deploy reminders --no-verify-jwt
   supabase secrets set RESEND_API_KEY=re_… REMINDER_FROM="Ginier & Co <devis@ginier-co.ch>" CRON_SECRET=<longue-chaine-aleatoire>
   ```

   `--no-verify-jwt` est voulu : la fonction est protégée par le secret `CRON_SECRET` (en-tête `x-cron-secret`).
3. Tester sans rien envoyer :

   ```bash
   curl -X POST "https://<ref>.supabase.co/functions/v1/reminders?dry=1" -H "x-cron-secret: <CRON_SECRET>"
   ```

4. Programmer l'appel quotidien : remplir puis lancer `supabase/cron_reminders.sql` dans le SQL Editor.
5. Dans l'app : Paramètres → « Activer la relance automatique ». Ensuite, dans chaque devis envoyé, cochez « Relance automatique par e-mail ».

Les e-mails reprennent le « Message de relance » des Paramètres. Ils partent sans le PDF en pièce jointe, et la réponse du client arrive sur l'e-mail de l'entreprise (Paramètres).

### 2. Vercel

1. Importer le repo GitHub `Nono2605/devis` (framework Vite détecté automatiquement).
2. Variables d'environnement : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`
   (Supabase → Project Settings → API ; la clé « anon » / « publishable », **jamais** la clé « service_role »).
3. Domaine optionnel `devis.ginier-co.ch` (CNAME chez Infomaniak).

### 3. Reprendre les devis de la phase 0

Sur l'appareil où l'ancienne version a servi : Paramètres → Exporter (ancienne version), puis dans la nouvelle,
une fois connecté : Paramètres → Importer un export. Les clients sont dédoublonnés (téléphone, puis e-mail) et la
numérotation reprend après le plus grand numéro importé.

### 4. iPhone

Safari → Partager → « Sur l'écran d'accueil ».
