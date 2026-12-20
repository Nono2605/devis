# Plan de l'app « Devis Ginier & Co » : prompt pour Claude Code

À placer à la racine du repo `Nono2605/devis` (sous le nom `PLAN.md`), puis dire à Claude Code : « Lis PLAN.md et réalise la phase N. » Travailler une phase à la fois et valider chaque phase avant de passer à la suivante.

## 0. Contexte

Tu développes une web app installable (PWA) pour Ginier & Co Sàrl, une entreprise de déménagement, transport et débarras à Genève et en Suisse romande (site : ginier-co.ch). Le patron (Calvin) l'utilise surtout sur iPhone, parfois sur ordinateur, pour :

1. créer des devis rapidement (sur place, en visio ou à partir de photos) ;
2. les envoyer au client par WhatsApp ou par mail avec un message préparé ;
3. suivre les statuts et relancer les clients sans réponse ;
4. transformer un devis accepté en facture avec QR-facture suisse ;
5. garder un historique complet des clients, devis, factures et actions.

Point de départ : le repo contient déjà une version de base fonctionnelle (Vite + React 19 + TypeScript + Tailwind v4 + vite-plugin-pwa + @react-pdf/renderer). On y trouve la saisie du devis, le calcul des totaux, le PDF, le partage, les statuts, les relances manuelles et les paramètres. Les données sont dans le stockage local, avec un mode Supabase minimal où chaque devis est enregistré comme un bloc JSON (jsonb) dans une seule table.

Ne pas tout réécrire : faire évoluer l'existant, garder le style visuel et réutiliser les composants.

### Identité visuelle (déjà en place, à conserver)

- Vert principal `#01432E`, vert 2 `#0b5a3e`, crème `#F5EBDB` / `#FBF8F3`, encre `#12271e`.
- Polices : titres en Rammetto One, texte en Archivo (Google Fonts).
- Mascotte : `public/mascotte.svg` (logo par défaut du PDF : `src/assets/mascotte.png`).

### Langue et formats

- Interface 100 % en français (Suisse).
- Montants en CHF au format `CHF 1'234.50`, total arrondi à 0.05, dates `jj.mm.aaaa`.
- TVA optionnelle (désactivée par défaut, taux réglable, 8.1 % par défaut). Le n° IDE est affiché ; la mention « TVA » seulement si l'entreprise est assujettie.

## 1. Règles pour toi (Claude Code)

- Travaille phase par phase, en petits commits clairs (`feat:`, `fix:`, `chore:`). Avant de commencer une phase, résume ce que tu vas faire. À la fin, liste ce qui a été fait et ce qui reste à tester à la main.
- Demande avant toute action destructive : suppression de données, migration qui modifie ou supprime des colonnes, `git push --force`, changement de schéma sur une base qui contient déjà des données.
- Les migrations SQL vont dans `supabase/migrations/` (une par changement, horodatée). Elles doivent pouvoir être relancées sans erreur (`if not exists`, etc.).
- Aucune clé secrète dans le front. Seules `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` sont exposées. Les clés Anthropic, Resend, etc. restent dans les secrets des Edge Functions Supabase.
- Toutes les tables ont la RLS activée. Teste les règles d'accès.
- Mobile d'abord : cibles tactiles de 44 px minimum, champs en 16 px (sinon iOS zoome), prise en compte des zones `safe-area`.
- TypeScript strict, pas de `any` sans raison. `npm run build` doit passer sans erreur à la fin de chaque phase.
- N'invente pas de tarifs, de textes légaux ou de coordonnées : laisse des champs à remplir dans Paramètres.
- Mets à jour le `README.md` (installation, variables, déploiement) quand quelque chose change.

## 2. Architecture cible

```
Front (Vercel)                     Supabase (région UE)
──────────────                     ─────────────────────
React PWA  ──auth/RLS──▶  Postgres : clients, devis, lignes, événements,
  │                                  factures, paramètres, compteurs
  │                       Storage   : photos (bucket privé), logos
  │                       Edge Fn   : intake (formulaire du site),
  │                                   estimate (IA photos), public-quote
  │                                   (lien client), reminders (cron)
  └── PDF généré côté client (@react-pdf/renderer)
```

- Front : Vite + React + TS, déployé sur Vercel. Garder le routage par hash (`#/devis/:id`) pour l'instant. Passer à `react-router` seulement si c'est vraiment utile.
- Données : Supabase obligatoire en production (voir § 6). Supprimer le mode « stockage local » une fois la migration terminée, ou le garder seulement comme mode démo en développement.
- Utilisateurs : une seule entreprise, mais plusieurs utilisateurs possibles (le patron, plus tard un employé). L'accès passe par une table `members` (rôles `owner` et `staff`).

## 3. Modèle de données (Supabase / Postgres)

Remplacer la table `quotes(data jsonb)` par un schéma structuré. Écrire une migration, plus un script qui importe les données de l'ancien format (et l'export JSON de l'app) vers le nouveau schéma.

```sql
members        (user_id uuid pk → auth.users, role text check in ('owner','staff'), name text, created_at)
settings       (id int pk default 1, data jsonb)            -- une seule ligne : entreprise, logo, TVA, tarifs, messages, IBAN…
counters       (key text pk, year int, value int)           -- 'quote', 'invoice' ; incrément atomique via fonction SQL
clients        (id uuid pk, name, phone, email, notes, created_at, updated_at, created_by)
quotes         (id uuid pk, number text unique, client_id → clients, status text,
                origin_address, origin_floor, origin_elevator bool,
                dest_address, dest_floor, dest_elevator bool,
                move_date date, volume text, notes text, discount numeric(10,2),
                vat_rate numeric(4,2) null,                 -- figé à l'envoi
                total_ht numeric(10,2), total_vat numeric(10,2), total numeric(10,2), -- recalculés à chaque sauvegarde
                valid_until date, sent_at, accepted_at, refused_at, cancelled_at,
                public_token text unique null,              -- lien client (phase 5)
                source text default 'manual',               -- 'manual' | 'site' | 'whatsapp'
                created_at, updated_at, created_by)
quote_lines    (id uuid pk, quote_id → quotes on delete cascade, position int,
                description text, quantity numeric(10,2), unit text, unit_price numeric(10,2))
quote_events   (id bigserial pk, quote_id → quotes on delete cascade, type text, -- created, edited, sent, reminder, accepted, refused, cancelled, reopened, invoiced, note
                channel text null,                          -- whatsapp | email | share | phone
                message text null, meta jsonb, created_at, created_by)
quote_photos   (id uuid pk, quote_id → quotes, storage_path text, caption text, created_at)
invoices       (id uuid pk, number text unique, quote_id → quotes null, client_id → clients,
                status text,                                -- draft | issued | paid | cancelled
                issue_date date, due_date date, paid_at date null,
                snapshot jsonb,                             -- copie figée : entreprise, client, lignes, totaux, TVA, IBAN
                total numeric(10,2), qr_reference text null,
                credit_note_for uuid → invoices null,       -- avoir
                created_at, created_by)
invoice_events (id bigserial pk, invoice_id → invoices, type text, message text, created_at, created_by)
```

Règles :

- RLS : une fonction `is_member()` (`exists(select 1 from members where user_id = auth.uid())`). Toutes les tables sont accessibles en lecture et écriture aux membres. `members` et `settings` ne sont modifiables que par un `owner`.
- Numérotation : la fonction `next_number('quote')` renvoie `D-2027-001` et `next_number('invoice')` renvoie `F-2027-0001`. Elle est atomique (`update … returning`) et repart à 1 chaque année. Les factures sont numérotées sans trou.
- Historique : chaque action importante écrit une ligne dans `quote_events` ou `invoice_events`, avec l'utilisateur qui l'a faite. On ne supprime jamais un événement.
- Factures immuables : une fois émise, une facture ne se modifie plus (règle en base : trigger qui refuse un `update` du snapshot ou des montants si `status <> 'draft'`). Une correction passe par l'annulation et un avoir. On ne supprime jamais une facture émise. Conservation de 10 ans.
- Suppression d'un devis : uniquement pour un brouillon jamais envoyé. Sinon, le statut passe à « annulé ».
- Index sur `quotes(status)`, `quotes(client_id)`, `quotes(updated_at)`, `clients(name)`, `clients(phone)`.

## 4. Phases

### Phase 1 : Supabase structuré, connexion et historique ⭐ prioritaire

1. Migrations du schéma § 3 (sans `invoices` pour l'instant si tu préfères la faire en phase 3), RLS, fonctions `is_member` et `next_number`.
2. Couche de données `src/data/` : fonctions typées (`listQuotes`, `getQuote`, `saveQuote` avec ses lignes, `addEvent`, `listClients`, `upsertClient`…). Le reste de l'app ne parle qu'à cette couche.
3. Clients : un client devient une entité à part. Dans l'éditeur, une recherche avec saisie automatique (nom ou téléphone) reprend un client existant ou en crée un. Nouvelle page `#/clients` (liste et recherche) et fiche client `#/clients/:id` avec tous ses devis et factures et l'historique.
4. Historique : un onglet « Historique » dans chaque devis montre la timeline de `quote_events` (date, utilisateur, canal, message envoyé).
5. Connexion par e-mail et mot de passe (inscription désactivée côté Supabase). Session persistante. Écran de connexion aux couleurs de la marque.
6. Import : un bouton dans Paramètres importe le fichier JSON exporté par l'ancienne version.
7. Enregistrement automatique conservé (anti-rebond). Si la sauvegarde échoue, afficher un message clair, sans perdre la saisie.

Critères d'acceptation : sur deux appareils connectés au même compte, un devis créé sur l'un apparaît sur l'autre. L'historique liste création, modifications importantes, envoi, relance et acceptation. Un utilisateur non connecté ne lit rien, ce qui est vérifié avec la clé anon sans session.

### Phase 2 : Relances et tableau de bord

1. Liste « À relancer » : devis `envoyé` ou `relancé` sans réponse depuis N jours (paramètre). Badge sur l'accueil.
2. Bouton « Relancer » : message préparé et modifiable, canal WhatsApp (lien `wa.me`), mail (`mailto`) ou partage natif avec le PDF. Chaque relance est enregistrée dans les événements, avec le canal et le texte.
3. Nombre de relances visible sur chaque devis. Option « ne plus relancer ».
4. Tableau de bord : devis en attente (nombre et CHF), taux d'acceptation sur 30 et 90 jours, chiffre accepté du mois, factures impayées (en phase 3).
5. (Optionnel, activable dans Paramètres, désactivé par défaut) : relance automatique par e-mail via une Edge Function `reminders` lancée chaque jour (pg_cron) et Resend. Elle n'envoie qu'aux devis qui ont l'option « relance auto » cochée, au maximum 2 relances, et écrit un événement. Aucun envoi WhatsApp automatique dans cette phase.

### Phase 3 : Factures avec QR-facture suisse

1. Paramètres : IBAN ou QR-IBAN, titulaire, adresse du créancier, délai de paiement (30 jours par défaut), texte de pied de facture.
2. Depuis un devis accepté : bouton « Créer la facture ». Il crée une facture brouillon pré-remplie (lignes modifiables, par exemple les heures réelles). Puis « Émettre » : numéro `F-AAAA-NNNN`, snapshot figé, plus aucune modification possible.
3. PDF de facture : même charte que le devis, avec le bulletin QR-facture en bas de la page 1 ou sur une page séparée. Utiliser la librairie `swissqrbill` (sortie SVG ou PDFKit, au choix : intégrer proprement dans le PDF). La référence est QRR si QR-IBAN, sinon SCOR ou sans référence.
4. Statuts : brouillon, émise, payée (date), annulée. Avoir pour corriger une facture émise.
5. Liste `#/factures` avec filtres (impayées, en retard, payées) et rappels de paiement (message préparé, événement enregistré).
6. Export comptable : CSV des factures sur une période (numéro, date, client, HT, TVA, TTC, statut, date de paiement).

Critères : le QR se scanne dans une app bancaire suisse avec le bon montant, l'IBAN, le créancier et la référence. Une facture émise est refusée en base si on tente de la modifier.

### Phase 4 : Photos et estimation du volume

1. Ajout de photos au devis (appareil photo ou galerie), compressées côté client (environ 1600 px max, en JPEG), stockées dans le bucket privé `quote-photos` (RLS : membres seulement), affichées avec des URL signées.
2. Option « joindre les photos en annexe du PDF ».
3. Estimation IA (Edge Function `estimate`, clé Anthropic côté serveur) : elle reçoit les photos et renvoie un JSON `{ objets: [{nom, quantite, volume_m3}], volume_total_m3, remarques, confiance }`. L'app l'affiche comme une proposition : le patron corrige et valide avant que quoi que ce soit aille dans le devis. Ajouter un message clair : « estimation indicative ».
4. Estimation des heures et du nombre de déménageurs à partir du volume, des étages et de l'ascenseur, selon des règles réglables dans Paramètres. Pas de valeurs inventées : des champs à remplir par le patron.

### Phase 5 : Lien client et acceptation en ligne

1. Bouton « Lien client » : génère `public_token` et une page publique `#/d/:token` (servie via une Edge Function `public-quote` qui lit le devis par son jeton, sans accès au reste). Elle affiche le devis aux couleurs de Ginier, avec PDF téléchargeable.
2. Le client peut accepter (nom, case « j'accepte les conditions », signature au doigt facultative) ou refuser (motif facultatif). Le statut et l'événement se mettent à jour, et le patron reçoit une notification par e-mail.
3. Le lien expire à la date de validité du devis. Aucune autre donnée n'est exposée.

### Phase 6 : Demandes du site → brouillons automatiques

1. Edge Function `intake` (POST JSON) appelée par le formulaire de ginier-co.ch en plus de Web3Forms (qui continue d'envoyer l'e-mail). Elle crée ou retrouve le client (par téléphone ou e-mail) et crée un devis `brouillon` avec `source = 'site'`, adresses, étages, date et remarques, plus les photos si le formulaire en envoie.
2. Anti-spam : champ piège (honeypot), limite par adresse IP, contrôle de la taille des données, CORS limité à `https://ginier-co.ch`.
3. Dans l'app, un badge « Nouvelles demandes » et un filtre « Origine : site ».
4. Fournir le petit extrait JavaScript à ajouter au formulaire du site, sans toucher à sa mise en page.

### Phase 7 (plus tard, à valider avant de commencer) : WhatsApp Business API

Réception des messages WhatsApp dans l'app, avec chaque conversation liée à un client. Un bot qui pose les questions manquantes, piloté par le statut du devis : il se tait si le statut est `humain`, `accepté`, `refusé` ou `annulé`, ou si un humain a répondu. Coûts Meta par message à prévoir. Ne pas commencer sans accord explicite.

## 5. Déploiement

1. Supabase : créer un projet en région UE. Lancer les migrations (`supabase db push` ou SQL Editor). Authentication → désactiver « Allow new users to sign up ». Créer l'utilisateur du patron et l'ajouter dans `members` avec le rôle `owner`.
2. Vercel : importer le repo GitHub `Nono2605/devis` (framework Vite détecté automatiquement). Variables : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`. Domaine optionnel `devis.ginier-co.ch` (CNAME chez Infomaniak).
3. Secrets des Edge Functions (selon la phase) : `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `NOTIFY_EMAIL`.
4. iPhone : Safari → Partager → « Sur l'écran d'accueil ».

## 6. Base de données : décision

Supabase est nécessaire en production : synchronisation entre iPhone et ordinateur, historique qui ne dépend pas du cache du navigateur, factures à conserver 10 ans, plusieurs utilisateurs possibles. Pour les tests, l'offre gratuite suffit. Pour l'usage réel, il faut l'offre Pro, car un projet gratuit est mis en pause après une semaine sans activité et n'a pas de sauvegardes automatiques. En attendant : export régulier (bouton d'export JSON dans Paramètres, plus l'export CSV des factures).

## 7. Tests minimum à chaque phase

- `npm run build` sans erreur.
- Parcours manuel décrit dans le résumé de fin de phase (créer, envoyer, relancer, accepter, facturer…).
- Tests unitaires (Vitest) pour : calcul des totaux et arrondi à 0.05, TVA, numérotation, remplacement des variables dans les messages, normalisation des numéros suisses pour `wa.me`.
- Vérification RLS : une requête sans session renvoie 0 ligne.
