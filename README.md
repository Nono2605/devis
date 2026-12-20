# Devis Ginier & Co

Web app installable (PWA) pour créer, envoyer et suivre les devis de **Ginier & Co Sàrl**
(déménagement, transport, débarras — Genève et Suisse romande).

Le plan de développement complet, par phases, est dans [`PLAN.md`](PLAN.md).

## État actuel (phase 0 : base)

- Liste des devis : recherche, filtres par statut, filtre « À relancer » et badge.
- Éditeur : client, départ et arrivée (adresse, étage, ascenseur), date, volume, lignes de prestations (avec catalogue), rabais, TVA optionnelle, validité, remarques.
- Enregistrement automatique (anti-rebond), avec un message clair si la sauvegarde échoue.
- PDF aux couleurs de Ginier (@react-pdf/renderer, chargé à la demande).
- Envoi par partage natif du PDF, WhatsApp (`wa.me`) ou e-mail (`mailto`), avec message préparé et modifiable.
- Statuts brouillon / envoyé / relancé / accepté / refusé / annulé, relances manuelles et historique des actions.
- Paramètres : entreprise, logo, TVA, délais, catalogue, modèles de messages, conditions, export et import JSON.

**Données :** pour l'instant, elles sont stockées **sur l'appareil uniquement** (stockage local du navigateur).
Exportez-les régulièrement (Paramètres → Exporter). La synchronisation Supabase arrive en phase 1.

## Développement

Prérequis : Node 20 ou plus récent.

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # tests unitaires (Vitest)
npm run build     # vérification TypeScript + build de production dans dist/
```

### Structure

```
src/
  data/       couche de données (seul point d'accès au stockage) + valeurs par défaut
  lib/        logique pure testée : formats CHF/dates, totaux, TVA, arrondi 0.05,
              numérotation, messages, téléphones wa.me, relances
  pages/      écrans : liste, éditeur, paramètres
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

## Déploiement (Vercel)

1. Importer le repo GitHub `Nono2605/devis` dans Vercel (framework Vite détecté automatiquement).
2. Aucune variable d'environnement n'est nécessaire pour la phase 0.
3. Domaine optionnel `devis.ginier-co.ch` (CNAME chez Infomaniak).

Sur iPhone : Safari → Partager → « Sur l'écran d'accueil ».
