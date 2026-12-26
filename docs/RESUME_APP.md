# Devis Ginier & Co : résumé complet de l'application

État au 23.12.2026, version **0.43.0**, branche `claude/determined-thompson-ls64vq`.
Pour le détail de chaque fonction : `README.md`. Pour reprendre le travail : `docs/REPRISE.md`.

## 1. En bref

Application web installable (PWA) de **Ginier & Co Sàrl**, entreprise de déménagement à Genève. Elle sert à :
recevoir les demandes des clients, faire les devis, les relancer, facturer avec QR-facture suisse, encaisser,
noter les dépenses et les heures de l'équipe, gérer les employés et le planning.

- Utilisée surtout sur **iPhone** (ajoutée à l'écran d'accueil), aussi sur ordinateur.
- Interface **en français**, montants en **CHF**.
- Deux rôles : **patron** (`owner`, Calvin) et **employé** (`staff`).
- Hébergement : **Vercel** (l'app) et **Supabase** en UE (base Postgres, stockage des fichiers, fonctions).
- Sans Supabase configuré, l'app tourne en **mode démo** (données dans le navigateur, bandeau jaune).

## 2. Menu

| Rubrique | Pages |
| --- | --- |
| Principal | Accueil, Demandes, Devis, Factures, Dépenses |
| Équipe | Planning, Employés, Heures |
| Gestion | Clients, Export comptable, Réglages |

Menu latéral : bouton ☰ ou glisser depuis le bord gauche sur téléphone ; toujours affiché sur grand écran.
Badges : devis à relancer (Accueil), nouvelles demandes, factures en retard.

## 3. Les pages et leurs fonctions

### Connexion
- E-mail et mot de passe, session gardée. Pas d'inscription : seuls les membres enregistrés entrent.

### Accueil (`#/`)
- Actions rapides : **+ Devis**, **+ Facture**, **+ Ticket**.
- **À faire** : devis à relancer, factures en retard, dépenses à rembourser, nouvelles demandes.
- **Le mois** : devis acceptés, encaissé, dépensé. **Suivi** : devis en attente, impayés, taux d'acceptation (30 et 90 jours).
- Les 3 prochains déménagements.

### Demandes (`#/demandes`)
- Arrivent du **site ginier-co.ch** (fonction `demande`) ou du **formulaire envoyé par lien**.
- Notification immédiate sur l'iPhone.
- Statuts : **nouvelle**, **devis** (un devis existe), **sans suite**.
- Fiche : prestation, date et volume en haut ; cartes **Départ** (vert) et **Arrivée** (terre) avec adresse, étage,
  ascenseur, camion et lien Plans ; logement et volume, services, précisions, photos. Sur ordinateur, deux colonnes
  (action, client, statut à droite). Boutons appel, e-mail, WhatsApp « Demander des photos ».
- **Créer le devis** : retrouve ou crée le client, pré-remplit adresses, étages, ascenseurs, date, cartons et le volume
  (seulement les m³ donnés par le client, jamais la surface), et enregistre tout de suite un brouillon.
- **+ Formulaire** : crée un lien personnel pour un client (usage unique, valable 48 h), envoyé par WhatsApp, SMS,
  e-mail ou copie. Liens en attente : renvoyer ou retirer.
- Supprimer un brouillon de devis remet la demande en « nouvelle ».

### Formulaire client (`#/formulaire/<jeton>`, public, sans compte)
- Par étapes : votre demande, date, départ, arrivée, volume (logement, pièces, surface, m³ si connu, meubles,
  cartons par type avec « ? » pour les dimensions, **photos facultatives** : 8 au plus, réduites sur le téléphone),
  inventaire des objets (facultatif), services, coordonnées.
- Saisie (et photos) gardée si le client ferme la page. Le lien ne marche plus après l'envoi.
- Les photos vont dans le stockage privé `request-photos` (rangées par lien) ; la fiche de la demande les montre en
  vignettes aux membres ; elles sont supprimées avec la demande (patron).

### Devis (`#/devis`, `#/devis/<id>`, `#/devis/nouveau`)
- **Liste** avec statut, recherche, filtre.
- **Nouveau devis en 8 étapes** : 1. Client, 2. Adresse de départ, 3. Adresse d'arrivée, 4. Date et volume,
  5. Inventaire (facultatif), 6. Prestations, 7. Prix et conditions, 8. Récapitulatif (points à compléter, aperçu PDF).
  « Valider et envoyer » ou « Brouillon ». Saisie interrompue reprise au retour.
- **Coller un message du client** (étape Client) : message WhatsApp / SMS / e-mail collé, ou capture d'écran lue
  sur le téléphone ; lecture sans IA (`src/lib/clientMessage.ts`) : nom, téléphone, e-mail, date, heure, adresses,
  étage, ascenseur, pièces, m², m³, objets et dimensions. Aperçu, puis client retrouvé ou créé et champs vides remplis.
- **Inventaire** : objets (nom, quantité, dimensions, fragile, à démonter, description), carte sur la fiche,
  page séparée à la fin du PDF ; repris de la demande du client.
- **Prestations** : une ligne simple par prestation ; « + Ajouter » propose le catalogue, des cartons (choix du
  carton et de la quantité) ou une ligne vide.
- **Fiche d'un devis (en cartes, même style que les demandes)** :
  - En haut (à droite sur ordinateur) : statut, onglets Devis / Historique, actions (Envoyer, Relancer, Accepté,
    Refusé, Créer la facture, Rouvrir, PDF, Dupliquer ou Renvoyer).
  - Cartes : Déménagement (date, horaire, volume, total), **Départ** (vert) et **Arrivée** (terre), Prestations et
    prix, Remarques, chacune avec son « Modifier ». Client (appel, e-mail, lien vers la demande) à part.
  - Sur ordinateur, deux colonnes ; sur téléphone, actions en haut, client et suivi sous le devis.
  - **Suivi du déménagement (interne)** : boutons **Planning** (calendrier, voir le planning, prévenir
    l'équipe sur WhatsApp), **+ Dépense**, **+ Heures**, avec un résumé.
  - Bas de page : Annuler le devis, ou Supprimer (brouillon jamais envoyé, ou devis annulé sans facture).
- Statuts : brouillon, envoyé, relancé, accepté, refusé, annulé. Numéro `D-AAAA-NNN` donné par la base.
- Envoi et relance : PDF par partage, WhatsApp ou e-mail, message préparé ; tout est noté dans l'historique.
- Enregistrement automatique ; flèche de retour qui propose Enregistrer / Ne pas enregistrer / Continuer.

### Revenus (`#/revenus`, patron seulement)
- Par mois ou par année : résultat = revenus HT (factures − avoirs, date d'émission) − charges (dépenses).
- TVA : assujetti → charges HT et TVA à reverser = TVA facturée − TVA des tickets ; non assujetti → charges TTC.
- Facturé / encaissé TTC, devis envoyés (acceptés, refusés, sans suite, en attente), taux d'acceptation,
  charges par catégorie, mois par mois. Calculs dans `src/lib/revenue.ts` (testés).

### Factures (`#/factures`, `#/factures/<id>`)
- Depuis un devis accepté (**une seule facture active par devis**) ou à la main : formulaire par étapes (`#/factures/nouvelle`, `src/pages/NewInvoice.tsx`).
- Client facultatif : « Client de passage » (`invoiceClientName`).
- Brouillon modifiable, puis **émission** : numéro `F-AAAA-NNNN` sans trou, contenu figé.
- PDF avec **bulletin QR suisse** (référence RF, ou QRR avec un QR-IBAN).
- **Marquer payée** : date et **moyen de paiement obligatoire** (virement, cash, TWINT, carte, autre).
- Correction : **Annuler par un avoir** (`A-AAAA-NNNN`), puis facture corrigée.
- Statuts affichés : brouillon, à payer, en retard, payée, annulée, avoir.
- Liste : filtres, recherche, total impayé, export CSV.
- Fiche en cartes comme les devis (`PageColumns`, `LinesList`, `PriceBlock` dans `src/components/Overview.tsx`).

### Dépenses (`#/depenses`)
- Photo du ticket (réduite, stockage privé `receipts`), montant au centime, date, fournisseur, catégorie,
  mode de paiement, TVA facultative, déménagement lié, remarque.
- « Payé de ma poche » → à rembourser → « Déjà remboursé ». Total du mois par catégorie.

### Planning (`#/planning`)
- Calendrier du mois des devis acceptés (option : aussi ceux en attente).
- Durée calculée d'après le devis (plus longue ligne en heures, sinon 4 h) ; début 08:00 sans heure.
- Fichier `.ics` pour le calendrier du téléphone ; message WhatsApp à l'équipe **sans les prix**.

### Employés (`#/employes`, `#/employes/<id>`)
- Liste (actifs puis inactifs) ; fiche : nom, fonction, mobile, e-mail, date d'entrée, actif.
- **Documents** : contrat, assurance, fiche de salaire, autre (PDF ou photo, 15 Mo max), filtrés par type.
- Documents **visibles par le patron seulement** (stockage privé `employee-docs`, lien d'ouverture de 5 minutes).
- Un employé qui a des documents ne peut pas être retiré : supprimer ses documents ou le désactiver.

### Heures (`#/heures`)
- Saisie pour un ou plusieurs employés ; l'horaire suit le devis lié (modifiable, avec pause).
- **Une seule saisie par personne, par devis et par jour.** Sans devis : saisie libre.
- Totaux par employé à la semaine ou au mois. Pas de taux horaire.

### Clients (`#/clients`)
- Recherche, fiche avec ses devis, factures et historique ; bouton « Formulaire » pour lui envoyer un lien.
- Nouveau client créé seulement à l'enregistrement ; doublon signalé (même téléphone ou e-mail).

### Export comptable (`#/export`)
- Période au choix : CSV des factures, des dépenses, des heures (pour la paie), ZIP des photos de tickets.

### Réglages (`#/plus`, `#/parametres/<section>`), modifiables par le patron
- **Entreprise et TVA** : coordonnées, logo du PDF, TVA.
- **Devis et relances** : validité, délai de relance, messages, conditions du PDF.
- **Prestations** : catalogue et cartons (description libre comme « Carton standard », dimensions, usage, prix).
- **Facturation** : IBAN ou QR-IBAN, titulaire, délai de paiement, pied de facture, messages.
- **Dépenses** : catégories.
- **Notifications** : activer sur l'appareil, choix des types, essai (la carte « Mise en route du serveur » est cachée).
- **Sauvegarde et import** : export JSON complet, import.

## 4. Règles métier

- Montants arrondis à 0.05 CHF (sauf tickets de dépense, au centime).
- **Factures émises immuables**, jamais supprimées, corrigées par avoir, gardées 10 ans.
- **Devis verrouillé** dès qu'une facture du devis est payée ; rouvrir un devis facturé émet d'abord un avoir.
- Paiement : moyen obligatoire ; une fois payée, ni la date ni le moyen ne changent (seul « Annuler le paiement »).
- Un devis qui a une facture n'est jamais supprimé.
- Heures : pas de doublon personne / devis / jour.
- Volume du devis en m³, estimé par l'entreprise ; la surface du client sert seulement d'indication.
- Pas d'e-mail automatique : seulement des notifications sur l'iPhone (chaque matin : devis à relancer,
  factures en retard ; tout de suite : nouvelles demandes).
- Historique des devis et factures : ni modifiable, ni supprimable.

## 5. Qui voit quoi (règles d'accès, RLS testée)

| Donnée | Patron | Employé | Public |
| --- | --- | --- | --- |
| Devis, clients, factures, demandes | tout | voit et travaille | rien |
| Réglages | modifie | lit | rien |
| Dépenses, heures | tout | voit ; modifie et supprime les siennes | rien |
| Documents des employés | tout | **rien** | rien |
| Formulaire par lien | — | — | envoie une fois avec un jeton valable |

## 6. Technique

- Vite, React 19, TypeScript strict, Tailwind v4, vite-plugin-pwa, @react-pdf/renderer, swissqrbill, supabase-js, Vitest.
- Routage par hash (`src/router.ts`). Données : interface `DataStore` (`src/data/types.ts`), versions Supabase
  (`src/data/supabase.ts`) et démo (`src/data/local.ts`).
- Fonctions Supabase (Deno) : `notify` (notifications push) et `demande` (demandes du site et formulaire).
  Déployées en collant `supabase/dashboard/*.ts` dans l'éditeur Supabase, « Verify JWT » désactivé.
- Tâche pg_cron `notifications-matin` (`supabase/cron_notify.sql`).
- Stockage privé : `receipts` (tickets), `employee-docs` (documents des employés).
- Vercel : seulement `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.

### Migrations (23, dans `supabase/migrations/`)

1. `20261220090000_schema` · 2. `_rls` · 3. `_functions` · 4. `20261220120000_reminders` ·
5. `20261221090000_invoices` · 6. `20261222090000_expenses` · 7. `20261223090000_planning_hours` ·
8. `20261224090000_quote_lock` · 9. `20261225090000_reference_month` · 10. `20261226090000_push` ·
11. `20261227090000_reopen_guard` · 12. `20261228090000_requests` · 13. `20261229090000_request_links` ·
14. `20261230090000_structured_address` · 15. `20261231090000_request_links_48h` ·
16. `20261231100000_request_quote_delete` · 17. `20270101090000_invoice_payment_method` ·
18. `20270102090000_invoice_payment_required` · 19. `20270103090000_quote_delete_cancelled` ·
20. `20270104090000_work_entries_no_duplicate` · 21. `20270105090000_employee_documents` ·
22. `20270106090000_request_photos` · 23. `20270107090000_quote_inventory`

Contrôle : `supabase/verifier_installation.sql` (lecture seule), une ligne ✓ ou ✗ par migration.
`supabase/install_all.sql` réunit toutes les migrations pour une base neuve.

## 7. État et suite

- Production confirmée jusqu'à la migration 19. **À lancer : 20, 21, 22 et 23**, puis vérifier les 23 lignes.
  Redéployer la fonction `demande` (photos et inventaire du formulaire).
- Avant le lancement : remplir les Réglages, faire relire conditions et pied de facture, essai complet sur iPhone,
  vider les données de test, brancher le site (`site.js`, retirer « À venir »), passer Supabase en offre Pro.
- Questions ouvertes : garder « Annuler le paiement » ? Phase 4 (photos et estimation IA), phase 5 (lien client
  et acceptation en ligne) à proposer. **Phase 7 (WhatsApp Business) : seulement avec accord explicite.**
