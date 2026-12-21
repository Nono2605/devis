# Formulaire du site → demandes dans l'app

Le formulaire de devis du site (`ginier-co.ch/devis.html`) continue d'envoyer l'e-mail habituel par Web3Forms.
On ajoute **un second envoi**, en parallèle, vers la fonction Supabase `demande` : la demande arrive alors
dans l'app (menu → **Demandes du site**), avec une notification sur l'iPhone et un bouton
« Créer le devis » qui pré-remplit le devis.

Si cet envoi échoue (réseau, Supabase en panne), le client ne voit rien de différent : l'e-mail Web3Forms
part comme avant et sert de copie de secours.

## 1. Côté Supabase (une fois)

1. **Migrations** : lancer `supabase/migrations/20261228090000_requests.sql` puis
   `supabase/migrations/20261229090000_request_links.sql` dans le SQL Editor (demandes, liens de formulaire et leurs
   règles d'accès ; ajoute aussi le choix « demandes » aux notifications).
   **Une fois ces deux étapes faites, les formulaires envoyés par lien marchent déjà**, sans toucher au site.
2. **Fonction** : Edge Functions → « Deploy a new function » → « Via Editor ».
   Coller le contenu de [`supabase/dashboard/demande.ts`](../supabase/dashboard/demande.ts).
   **Avant « Deploy function », renommer la fonction en `demande`** (le nom ne se change plus ensuite).
   Puis, dans la fonction → Details, **désactiver « Enforce JWT verification »** : c'est un formulaire public ;
   la fonction se protège elle-même (voir plus bas).
   Elle reprend les secrets VAPID déjà créés pour `notify` : rien à ajouter.
3. **Essai** (sans le site), depuis un terminal ou https://reqbin.com :

   ```bash
   curl -X POST https://VOTRE_REF.supabase.co/functions/v1/demande \
     -H "Content-Type: application/json" \
     -d '{"Nom":"Essai","Telephone":"079 000 00 00","Prestation":"Déménagement"}'
   ```

   Réponse attendue : `{"ok":true,"id":"…","notified":1}`. La demande apparaît dans l'app.
   Supprimez-la ensuite (patron : bouton « Supprimer » dans la demande).

## 2. Côté site (`site.js`, fonction `initQuoteForm`)

Juste **après** la ligne `data.delete("attachment");`, ajouter :

```js
      // Copie de la demande dans l'app Ginier (en plus de l'e-mail Web3Forms).
      // Un échec ici ne change rien pour le client : l'e-mail part quand même.
      try {
        var demande = {};
        data.forEach(function (v, k) {
          if (k === "access_key" || k === "botcheck" || typeof v !== "string") return;
          demande[k] = demande[k] ? demande[k] + ", " + v : v;
        });
        fetch("https://VOTRE_REF.supabase.co/functions/v1/demande", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(demande),
          keepalive: true
        }).catch(function () {});
      } catch (err) {}
```

Remplacer `VOTRE_REF` par la référence du projet Supabase (celle de l'adresse `https://VOTRE_REF.supabase.co`).
Rien d'autre ne change dans le site : mêmes champs, même message de confirmation.

Les cases à cocher multiples (« Meubles », « Aménagement ») sont réunies en une ligne : « Démontage au départ,
Fourniture de cartons ».

## Ce que fait la fonction `demande`

- Accepte seulement les envois venant de `https://ginier-co.ch` et `https://www.ginier-co.ch`
  (autre adresse : secret `ALLOWED_ORIGINS`, adresses séparées par des virgules).
- Ignore les robots (case cachée `botcheck` cochée) sans le leur dire.
- Exige un nom et un téléphone ou un e-mail ; limite la taille de chaque champ et de la demande.
- 5 demandes par heure au plus depuis une même adresse IP, 60 par heure en tout. L'adresse IP n'est pas
  enregistrée, seulement une empreinte (SHA-256 salé) qui sert à cette limite.
- Enregistre la demande, puis envoie la notification aux appareils qui ont gardé « Nouvelles demandes du site »
  (Réglages → Notifications).

## Dans l'app

- **Demandes du site** (menu, badge des nouvelles ; aussi dans « À faire » à l'accueil) : onglets « À traiter » et
  « Toutes ».
- Une demande : coordonnées (appeler, e-mail, WhatsApp « Demander des photos »), tout ce que le client a rempli,
  « Créer le devis », « Classer sans suite » / « Remettre à traiter », « Supprimer » (patron).
- **Créer le devis** : retrouve le client par téléphone ou e-mail (sinon crée sa fiche), puis ouvre le nouveau devis
  à l'étape Déménagement, avec adresses, étages, ascenseurs, date souhaitée (si elle est écrite comme une date) et
  volume (pièces, m²) déjà remplis. Le détail de la demande reste dépliable en haut de chaque étape ;
  **il n'est jamais copié dans les remarques du devis** (qui sont imprimées sur le PDF du client).
  Les prix restent à saisir. À la création, la demande passe à « Devis créé » et le devis affiche un lien vers elle.
- Le contenu d'une demande ne se modifie pas (règle en base) : seuls son statut et le devis lié changent.

## Données personnelles

Les demandes contiennent des données personnelles (nom, téléphone, adresses). Elles sont stockées dans Supabase,
lisibles seulement par les membres de l'équipe connectés. Pensez à supprimer les demandes dont vous n'avez plus
besoin, et à vérifier avec votre client que la page de confidentialité du site mentionne ce traitement
(texte à rédiger par lui : l'app n'en fournit pas).

## Formulaire envoyé par lien (sans le site)

Pour un client venu autrement (bouche à oreille, appel) : Demandes → « + Formulaire » (ou « Formulaire » sur la fiche
du client). L'app crée un lien personnel `https://<adresse de l'app>/#/formulaire/<jeton>` :

- une seule demande par lien (le lien ne marche plus une fois le formulaire envoyé), valable 48 heures ; « Renvoyer » ou retirer dans « Formulaires envoyés, en attente » ;
- le client n'a besoin d'aucun compte ; il voit le même formulaire que sur le site, avec son nom pré-rempli ;
- la fonction `demande` vérifie le jeton (64 caractères aléatoires), refuse un lien utilisé, expiré ou retiré,
  et ne renvoie au formulaire que le prénom/téléphone pré-remplis et le nom de l'entreprise ;
- la demande arrive dans Demandes (« Formulaire envoyé »), avec la même notification et le même « Créer le devis ».

Le lien utilise l'adresse de l'app (Vercel). Pour une adresse plus parlante, ajouter un domaine comme
`devis.ginier-co.ch` (Vercel → Domains, puis un CNAME chez Infomaniak).

## Adresses

Le formulaire envoyé par lien demande la rue et le numéro, le NPA, la ville et le pays (`NPA_depart`,
`Ville_depart`, `Pays_depart`, idem `_arrivee` ; pays vide = Suisse). Le formulaire du site peut garder son champ
`Adresse_depart` unique : l'adresse entière va alors dans « Rue et numéro » du devis. S'il ajoute un jour ces champs
séparés avec les mêmes noms, ils sont repris automatiquement.
