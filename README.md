# Devis Ginier & Co

Web app installable (PWA) pour créer, envoyer et suivre les devis de **Ginier & Co Sàrl**
(déménagement, transport, débarras — Genève et Suisse romande).

Le plan de développement complet, par phases, est dans [`PLAN.md`](PLAN.md).

## État actuel (phases 0 à 3, plus dépenses, planning et heures)

- **Connexion** par e-mail et mot de passe (inscription désactivée côté Supabase), session persistante. Accès réservé aux membres (`members` : rôle `owner` ou `staff`).
- **Données dans Supabase** (Postgres) : clients, devis, lignes et historique, synchronisés entre l'iPhone et l'ordinateur. L'app recharge les données quand on y revient.
- **Clients** : une fiche par client. Dans un devis ou une facture, recherche par nom, téléphone ou e-mail pour reprendre un client existant ou en créer un. Un nouveau client s'ouvre en formulaire (nom obligatoire) et n'est créé qu'avec « Enregistrer le client » : « Annuler » ne laisse aucune fiche vide. Si le téléphone ou l'e-mail correspond à un client déjà enregistré, l'app le signale avec « Utiliser ce client ». Même formulaire pour « Nouveau » dans la page Clients. Page `#/clients` et fiche client avec ses devis et son historique.
- **Nouveau devis par étapes** (+ Devis, depuis l'accueil, la liste ou une fiche client) : 1. Client, 2. Adresse de départ, 3. Adresse d'arrivée, 4. Date et volume (date, heure de début, volume), 5. Prestations (une ligne simple par prestation : description, quantité × prix et total ; on la touche pour la modifier, la déplacer ou la supprimer. Un bouton « + Ajouter » en bas propose les articles du catalogue (main d’œuvre comprise), des cartons (la ligne s'ouvre pour choisir la taille et la quantité, au prix de Réglages → Prestations → Cartons) ou une ligne vide à remplir ; un tarif différent pour un client se change sur la ligne ajoutée. Même présentation en modifiant un devis ou une facture ; une ligne « Main d’œuvre » en heures d'office, au prix du catalogue s'il en a une ; unité choisie dans une liste : h, forfait, carton, pièce, jour, km, m³, lot), 6. Prix et conditions (rabais, TVA, validité, remarques), 7. Récapitulatif avec les points à compléter, l'aperçu PDF et « Modifier » sur chaque partie. « Valider et envoyer » crée le devis (le numéro n'est attribué qu'à ce moment) et ouvre l'envoi au client ; « Brouillon » le crée sans l'envoyer. Une saisie interrompue est reprise au retour (gardée sur l'appareil). Un devis existant s'ouvre sur une **fiche en cartes**, comme les demandes : résumé du déménagement (date, horaire, volume, total), cartes **Départ** (vert) et **Arrivée** (terre) avec l'adresse en grand, l'étage, l'ascenseur et un lien Plans (côte à côte sur ordinateur, l'une sous l'autre sur téléphone), prestations et prix (total en grand), remarques. Sur ordinateur, les actions (envoyer, relancer, accepté/refusé, PDF…), le client (appel, e-mail, lien vers la demande), les relances, la facturation et le suivi interne sont dans une colonne à droite ; sur téléphone, les actions sont en haut et le client sous le devis. Chaque partie a « Modifier » qui ouvre son formulaire, puis « Terminé » (enregistrement automatique). Pas de « Modifier » sur un devis verrouillé. En bas, **Suivi du déménagement (interne)** : trois boutons, Planning (ajout au calendrier, planning, prévenir l'équipe sur WhatsApp), + Dépense et + Heures, avec un résumé (date et heure, nombre de tickets et montant, heures et personnes) ; le détail des tickets et des heures se consulte dans Dépenses et Heures. Un devis accepté sans facture propose « Créer la facture » en tête des actions. Suppression : un brouillon jamais envoyé, ou un devis annulé (« Supprimer le devis », avec son historique) ; un devis qui a une facture, même annulée par un avoir, est gardé avec elle (migration `20270103090000_quote_delete_cancelled.sql`).
- **Adresses structurées** (v0.12) : rue et numéro, NPA, ville, pays (Suisse par défaut, le pays n'est écrit que hors de Suisse) pour le départ et l'arrivée des devis, l'adresse de facturation des clients et le formulaire envoyé par lien. Les PDF, le planning, le message à l'équipe, le calendrier et le lien Plans utilisent l'adresse complète. Le bulletin QR prend la rue, le NPA, la ville et le pays du client (débiteur à l'étranger possible) ; une ancienne fiche dont l'adresse tient sur une ligne (« Rue X 3, 1205 Genève ») reste reconnue. Les adresses déjà saisies restent dans « Rue et numéro », NPA et ville à compléter si besoin. Le formulaire du site, lui, garde son champ Adresse unique. L'adresse de l'entreprise (Réglages) reste un seul champ.
- **Flèche de retour (en haut à gauche)** dans un nouveau devis, un devis existant ou un brouillon de facture : s'il y a des modifications, l'app demande « Enregistrer », « Ne pas enregistrer » (retour à l'état d'ouverture) ou « Continuer la modification ». Dans un nouveau devis, « Enregistrer le brouillon » le crée tout de suite dans la liste des devis, même depuis la première étape. Le bouton « Retour » du bas (étape précédente) et le menu ne demandent rien.
- **Devis** : client, départ et arrivée (adresse, NPA, ville, pays, étage, ascenseur), date, volume, lignes (avec catalogue), rabais, TVA optionnelle, validité, remarques. Enregistrement automatique, avec un message clair si la sauvegarde échoue (la saisie reste à l'écran).
- **Montants** en CHF, tous arrondis à 0.05 (lignes, sous-total, rabais, TVA, total).
- **PDF** aux couleurs de Ginier. Envoi par partage natif, WhatsApp (`wa.me`) ou e-mail, avec message préparé.
- **Statuts et historique** : brouillon / envoyé / relancé / accepté / refusé / annulé. Chaque action (création, modification, envoi, relance…) est enregistrée avec la personne, le canal et le message. L'historique n'est ni modifiable ni supprimable.
- **Numérotation** `D-AAAA-NNN` attribuée par la base (atomique, repart à 1 chaque année).
- **Tableau de bord** (accueil) : devis en attente (nombre et CHF), taux d'acceptation sur 30 et 90 jours (acceptés / envoyés), chiffre accepté du mois, liste « À relancer » avec un bouton qui ouvre directement la relance préparée. Badge sur l'onglet Accueil.
- **Relances** : message préparé et modifiable, par WhatsApp, e-mail ou partage du PDF, enregistré dans l'historique. Nombre de relances visible partout. Option « Ne plus relancer » par devis.
- **Relance automatique par e-mail** : retirée de l'interface (v0.8.2). La fonction `reminders` et ses colonnes restent dans le code et la base, mais l'app coupe le réglage : aucun e-mail automatique ne part. Les relances se font à la main depuis le devis.
- **Notifications push** (Réglages → Notifications, à activer sur chaque appareil) : tout de suite à chaque nouvelle demande du site ; chaque matin, « Devis à relancer » (mêmes règles que la liste « À relancer ») et « Facture en retard » (échéance dépassée, sans rappel de paiement depuis N jours). Un même devis ou une même facture n'est rappelé qu'une fois tous les N jours (« Relancer après »). Toucher la notification ouvre le devis, la facture ou la liste. Choix demandes / devis / factures par appareil, bouton « Envoyer un essai ». Sur iPhone : iOS 16.4 au minimum et app ajoutée à l'écran d'accueil. Envoi par l'Edge Function `notify` (Web Push chiffré, sans service payant).
- **Formulaire envoyé par lien** (Demandes → « + Formulaire », ou « Formulaire » sur une fiche client) : pour un client venu par le bouche à oreille ou un appel. L'app crée un lien personnel (usage unique : une fois le formulaire envoyé, le lien ne marche plus ; valable 48 heures), envoyé par WhatsApp, SMS, e-mail ou copie. Le client remplit sur son téléphone, sans compte, les mêmes champs que sur le site, **par étapes** (votre demande, date avec calendrier et précision libre, adresse de départ, adresse d'arrivée (sautée pour un aménagement d'intérieur), volume (pièces, surface, volume en m³ facultatif s'il le connaît, meubles et cartons choisis dans des menus déroulants de nombres ; case « Besoin de cartons » qui ouvre le nombre de cartons par taille, avec « ? » pour les dimensions ; par défaut S, M, L (40 × 30 × 30, 50 × 35 × 35, 60 × 40 × 40 cm), et dans Réglages → Prestations → Cartons on ajoute, supprime ou modifie les cartons (description comme « Carton standard », dimensions, usage, prix à la pièce ; une ancienne taille courte « M » s'affiche « Carton M ») ; si le client en demande, « Créer le devis » ajoute une ligne par taille avec le nombre demandé et ce prix), **photos facultatives** à l'étape Volume, puis une étape **Inventaire (facultatif)** (galerie ou appareil photo, 8 au plus, réduites sur le téléphone puis envoyées une à une, retirables avant l'envoi ; stockage privé `request-photos`, migration `20270106090000_request_photos.sql`), services, coordonnées ; saisie reprise s'il ferme la page avant d'envoyer, photos comprises ; page `#/formulaire/<jeton>` de l'app) ; la demande arrive dans Demandes avec une notification, et « Créer le devis » la pré-remplit pareil. Liens en attente : « Renvoyer » ou retirer.
- **Inventaire des objets** (facultatif) : étape « Inventaire » du nouveau devis (après Date et volume), du formulaire envoyé au client (après Volume), et carte « Inventaire » sur la fiche d'un devis (« Modifier »). Un objet par ligne : nom, quantité (− / +), dimensions en cm (longueur, largeur, hauteur, facultatives), « Fragile », « À démonter », petite description ; objets courants proposés d'un toucher (Canapé, Armoire, Piano…), 150 au plus. Total des objets et volume estimé des objets mesurés. L'inventaire du client s'affiche sur la demande et passe dans le devis créé depuis elle. Sur le PDF, le devis reste identique et l'inventaire s'ajoute sur une **page séparée** à la fin (quantité, objet, dimensions, remarques). Migration `20270107090000_quote_inventory.sql` (colonne `inventory` des devis) et fonction `demande` à recoller (champ « Inventaire » plus long autorisé).
- **Coller un message du client** (Nouveau devis, étape Client) : on colle le message WhatsApp, SMS ou e-mail du client (bouton « Coller » ou appui long), ou on lit une capture d'écran de la conversation (lecture du texte sur le téléphone, comme les tickets). L'app y cherche, sans IA et sans rien envoyer : nom (expéditeur WhatsApp, « je m'appelle… », signature), téléphone, e-mail, date (« 15 mars », « 15.03 » ; année suivante si la date est passée) et heure, adresses de départ et d'arrivée (rue, NPA, ville ; « départ », « arrivée », « on va »… sinon dans l'ordre du message), étage et ascenseur, pièces, m², m³, objets avec quantités, dimensions (« 200x60x220 », « 1.80 x 0.90 »), « fragile », « à démonter ». Aperçu de ce qui a été trouvé, puis « Remplir le devis » : client retrouvé (même téléphone ou e-mail) ou créé, seuls les champs encore vides du devis remplis, objets ajoutés à l'inventaire. Ne marche pas à tous les coups : on vérifie chaque étape. Les photos de meubles ne sont pas analysées (il faudrait une IA).
- **Demandes** (menu → Demandes, badge des nouvelles, aussi dans « À faire ») : le formulaire de devis de `ginier-co.ch` envoie, en plus de son e-mail, une copie à la fonction `demande`. Notification immédiate sur les appareils abonnés. Chaque demande s'affiche en fiche claire : en haut prestation, date souhaitée et volume ; puis **Départ** (carte verte) et **Arrivée** (carte terre), chacun avec son adresse en grand, l'étage, l'ascenseur, le camion et un lien Plans (côte à côte sur ordinateur, l'un sous l'autre sur téléphone ; une seule carte « Adresse » pour un aménagement d'intérieur) ; puis logement et volume en cases, services, précisions du client. Sur ordinateur, « Créer le devis », le client (appel, e-mail, WhatsApp « Demander des photos ») et le statut restent dans une colonne à droite ; la même fiche s'affiche pendant la saisie du devis ; les photos jointes par le client (formulaire par lien) s'affichent en vignettes, touchées pour les voir en grand (visibles par les membres, supprimées avec la demande). « Créer le devis » retrouve le client (même téléphone ou e-mail ; sa fiche est complétée là où elle est vide) ou crée sa fiche avec le nom, le téléphone, l'e-mail et l'adresse de départ de la demande, pré-remplit adresses, étages, ascenseurs, date, volume et cartons (le volume en m³ seulement si le client l'a indiqué, jamais la surface ; sous le champ Volume, « Le client indique : Appartement · 4 pièces · 90 m² · 20 meubles » aide à l'estimer), et **enregistre tout de suite le devis en brouillon** (avec son numéro), lié à la demande et enregistré au fur et à mesure ; « Abandonner » le supprime et la demande redevient « Nouvelle ». Plus généralement, supprimer un brouillon lié à une demande (depuis le devis ou la liste) remet la demande « Nouvelle », à traiter (trigger de la base, migration `20261231100000_request_quote_delete.sql`). En revenant sur la demande, « Reprendre le brouillon » rouvre la saisie là où elle en était (le brouillon est aussi dans la liste des devis) ; le détail reste visible pendant la saisie mais n'est jamais copié sur le devis du client. Statuts, d'après le devis lié : **Nouvelle** et **Devis en brouillon** restent dans « À traiter » (badge, accueil) tant que le devis n'est pas envoyé ; **Traitée · devis envoyé** dès l'envoi ; **Devis annulé** si le devis est annulé : la demande revient dans « À traiter » et propose « Refaire un devis » (nouveau brouillon lié, l'ancien reste dans la liste des devis) ; **Sans suite** avec « Ne pas donner suite » (« Remettre à traiter » pour revenir). Mise en place : [docs/site-formulaire.md](docs/site-formulaire.md).
- **Factures** (phase 3) : depuis un devis accepté (« Créer la facture » : une seule facture active par devis ; le bouton disparaît dès qu'une facture existe, même en brouillon, et ne revient que si elle est annulée par un avoir) ou à partir de rien. Brouillon modifiable, puis **émission** : numéro `F-AAAA-NNNN` attribué par la base, sans trou, et contenu figé (client, lignes, entreprise, coordonnées bancaires).
- **Bulletin QR suisse** en bas de la page 1 du PDF (norme SIX, 210 × 105 mm, texte en Helvetica), avec une référence lisible : mois et année d'émission puis numéro de la facture (F-2026-0002 émise en décembre 2026 → `RF16 1226 0002`). **Référence RF** (ISO 11649) avec un IBAN ordinaire : les 2 chiffres après « RF » sont une clé de contrôle obligatoire calculée automatiquement (la banque refuse une référence mal recopiée). **QRR** (27 chiffres) si le compte est un QR-IBAN. Une facture déjà émise garde sa référence.
- **Nouvelle facture à la main** (Factures → Nouvelle, ou Accueil ; page `#/factures/nouvelle`) : formulaire par étapes comme le devis (client, objet, prestations, prix et remarques, récapitulatif), puis « Brouillon » ou « Émettre la facture ». Rien n'est créé avant ; la saisie est gardée sur l'appareil et reprise. La flèche retour propose d'enregistrer le brouillon ou non. Une facture n'est pas forcément liée à un devis, et le **client est facultatif** : sans client, la facture (écran, PDF, liste, export) indique « Client de passage » et le bulletin QR laisse « Payable par » vide.
- **Brouillon de facture** : même fiche lisible que le devis, avec « Modifier » par partie (client, objet, prestations, prix, remarques). Pour un avoir, seuls l'objet et le motif se modifient. Une fois émise, la facture n'a plus aucun « Modifier ». Même mise en page en cartes que les demandes et les devis : sur PC, contenu à gauche (facture, prestations et prix, remarques) et colonne à droite (statut, actions, client avec boutons appel et e-mail, paiement, historique). Nouveau client (Clients → Nouveau, `#/clients/nouveau`) : formulaire par étapes (nom, contact avec alerte si le téléphone ou l'e-mail existe déjà, adresse, notes, récapitulatif) ; la flèche retour propose d'enregistrer ou non. La fiche client suit le même style : coordonnées (avec « Modifier »), chiffres clés (devis, accepté, facturé, à encaisser) et boutons à droite, devis et factures à gauche.
- **Factures immuables** : une facture émise ne se modifie plus et ne se supprime jamais (règle dans la base, trigger). Pour corriger : « Annuler par un avoir » (`A-AAAA-NNNN`, la facture passe en « Annulée »), puis « Créer une facture corrigée ». Seuls les brouillons se suppriment.
- **Devis verrouillé après paiement** : dès qu'une facture du devis est payée, le devis ne se modifie plus (contenu, lignes, statut), dans l'app comme dans la base (trigger). Pour le corriger : ouvrir la facture → « Annuler par un avoir » (ou « Annuler le paiement »), modifier le devis, puis créer une nouvelle facture. Une facture émise mais pas encore payée laisse modifier le devis tant qu'il est accepté. **Rouvrir** un devis facturé (même avec une facture non payée) annule d'abord la facture par un avoir, émis tout de suite, après une confirmation qui le dit clairement ; la base refuse toute réouverture tant qu'une facture émise du devis n'est pas annulée (trigger).
- **Paiement** : « Marquer payée » avec la date et le moyen de paiement (virement, cash, TWINT, carte, autre), **obligatoire** pour confirmer ; affiché dans la liste, le détail, l'historique et l'export CSV. Une fois payée, le paiement ne se modifie plus (la base le refuse) ; seul « Annuler le paiement » le retire pour le refaire. Migrations `20270101090000_invoice_payment_method.sql` et `20270102090000_invoice_payment_required.sql`. Statuts affichés : brouillon, à payer, en retard, payée, annulée, avoir.
- **Envoi et rappel de paiement** : PDF par partage, WhatsApp ou e-mail avec message préparé, enregistré dans l'historique de la facture. Les rappels sont manuels.
- **Liste des factures** (`#/factures`) : filtres (impayées, en retard, payées, brouillons, avoirs), recherche, total impayé, badge des retards sur l'onglet. **Export CSV** pour la comptabilité (séparateur `;`, UTF-8, avoirs en négatif). Carte « Factures impayées » à l'accueil, factures dans la fiche client et dans le devis.
- **Navigation** : menu latéral. Sur téléphone, il s'ouvre avec le bouton ☰ en haut à gauche ou en glissant le doigt depuis le bord gauche de l'écran, et se ferme en touchant le fond, en glissant vers la gauche ou en choisissant une page. Sur grand écran (≥ 1024 px), il reste affiché. Rubriques : Accueil, Demandes du site, Devis, Factures, Dépenses ; Équipe (Planning, Employés, Heures) ; Gestion (Clients, Revenus (patron), Export comptable, Réglages). Badges des relances et des factures en retard. Une couleur par espace (vert devis, bleu factures, terre dépenses).
- **Accueil** : actions rapides (+ Devis, + Facture, + Ticket), « À faire » (relances, factures en retard, dépenses à rembourser), le mois en cours (devis acceptés, encaissé, dépensé) et le suivi (devis en attente, impayés, taux d'acceptation).
- **Dépenses** : photo du ticket (appareil photo ou galerie, réduite à 1600 px en JPEG, stockage privé `receipts`), montant TTC au centime (un ticket n'est pas arrondi à 0.05), date, fournisseur, catégorie, mode de paiement, TVA facultative, déménagement concerné, remarque. « Payé de ma poche » → à rembourser, puis « Déjà remboursé ». Total du mois par catégorie. Dans un devis : bouton « + Dépense » avec le nombre de tickets liés et leur montant. Suppression par le patron ou la personne qui a saisi le ticket. Nouveau ticket : formulaire par étapes (photo, montant, catégorie, paiement, détails, récapitulatif) ; la flèche retour propose d'enregistrer ou non, aussi en modifiant une dépense. **Lecture du ticket** : après la photo, le texte est reconnu sur le téléphone (Tesseract, sans IA en ligne ni envoi de l'image ; fichiers copiés dans `public/ocr` par `scripts/copy-ocr.mjs` avant `dev` et `build`, non mis en cache hors ligne) ; des règles (`src/lib/receipt.ts`) repèrent total, date, magasin, TVA et catégorie, et ne remplissent que les champs encore vides. Pas toujours juste : tout reste modifiable. Fiche d'une dépense : même style en cartes que les devis (photo avec Agrandir / Remplacer / Retirer sous l'image, puis Ticket, Catégorie et paiement, Détails, chacun avec « Modifier » ; bouton d'enregistrement affiché seulement s'il y a des modifications).
- **Revenus** (menu → Gestion → Revenus, patron seulement ; page `#/revenus`) : par mois ou par année. **Résultat** = revenus hors TVA (factures émises moins avoirs, à leur date d'émission, comme l'export comptable) − charges (dépenses à la date du ticket). TVA : si l'entreprise facture la TVA (Réglages, ou TVA sur une facture de la période), la TVA facturée n'est pas un revenu et la TVA indiquée sur les tickets est récupérable : charges comptées HT, et **TVA à reverser** = TVA facturée − TVA récupérable. Sans TVA, la TVA des tickets est une charge (montants TTC). Aussi : facturé et encaissé TTC (factures payées dans la période), **devis envoyés** de la période (acceptés, refusés, sans suite = annulés, « Ne plus relancer » ou sans réponse depuis 30 jours, en attente), taux d'acceptation et montant accepté, charges par catégorie, et mois par mois pour l'année. Salaires non compris sauf s'ils sont saisis en dépenses.
- **Planning** (menu → Planning) : calendrier du mois avec les devis acceptés à leur date (option : aussi les devis en attente). Seule l'heure de début se saisit dans le devis (facultative ; sans heure, le planning compte 08:00). La durée est calculée d'après le devis : la plus longue ligne en heures (« h », « heure(s) ») ou en minutes, par exemple « Camion + 3 déménageurs : 5 h » → 08:00 – 13:00 ; sans ligne en heures (forfait), 4 h. Pour chaque déménagement : client, téléphone et e-mail cliquables, adresses de départ et d'arrivée (lien vers Plans), étage et ascenseur, volume, remarques. Les 3 prochains apparaissent à l'accueil. Chaque déménagement du jour s'affiche en cartes, comme un devis : client (appel, e-mail), horaire, volume et total, « Prévenir l'équipe sur WhatsApp », boutons Devis / Calendrier / Heures, puis cartes **Départ** (vert) et **Arrivée** (terre) avec étage, ascenseur et lien Plans, et les remarques. Sur ordinateur, le calendrier et la liste du mois sont à droite.
- **Prévenir l'équipe sur WhatsApp** (devis accepté, dans le devis et dans le planning) : message préparé avec la date, l'heure de début et de fin prévue, le client et son téléphone, les adresses avec lien Plans, le volume et les remarques, **sans les prix**. Un bouton par employé (son mobile se saisit dans menu → Employés ; sans numéro, WhatsApp demande le contact) et « Autre contact ou groupe ». L'envoi est noté dans l'historique du devis.
- **Ajout au calendrier du téléphone** : fichier `.ics` par déménagement, proposé seulement une fois le devis accepté (bouton dans le devis ou dans le planning), ou tous les déménagements à venir d'un coup. L'événement contient les adresses, le contact du client, le volume, le montant et un lien vers le devis ; fin = début + durée du devis ; rappel 12 h avant. Le fichier ne se met pas à jour tout seul : si l'heure change, il faut l'ajouter à nouveau.
- **Heures de l'équipe** (menu → Heures, + Heures à l'accueil, ou depuis le devis / le planning) : choisir un ou plusieurs employés (ou « Nouvel employé » : ajouté à l'équipe par le patron, pour cette saisie seulement par un employé), puis le déménagement. L'horaire suit alors le devis : date, début au rendez-vous (08:00 sinon), fin selon la durée du devis (4 h pour un forfait), sans pause. « Modifier l'horaire » permet de saisir les heures réelles et la pause ; « Reprendre l'horaire du devis » revient au calcul. Sans devis (dépôt, entretien…), saisie libre. Totaux par employé à la semaine (numéro ISO) ou au mois, heures du déménagement en bas du devis (« Heures de l'équipe (interne) », jamais sur le PDF). La liste des employés se gère dans menu → Employés (patron). Modification et suppression par le patron ou la personne qui a saisi. Une seule saisie par personne, par devis et par jour : une deuxième est refusée avec un message (« modifiez la saisie existante ») ; un déménagement sur deux jours garde une saisie par jour, et les saisies sans devis ne sont pas contrôlées (migration `20270104090000_work_entries_no_duplicate.sql`, les doublons déjà saisis restent à corriger à la main). Aucun taux horaire n'est appliqué. Recherche par employé (champ ou noms à toucher, sans tenir compte des accents), classement « Par jour » ou « Par employé » (chaque personne avec ses jours dans l'ordre et son total), bouton CSV de ce qui est affiché. Le CSV des heures (ici ou dans Export comptable) est rangé par mois, puis par employé (ordre alphabétique), puis par date, avec le total de chaque employé et du mois, et un récapitulatif par employé quand la période couvre plusieurs mois. Saisie par étapes (personnes, déménagement, horaire, remarque, récapitulatif) ; une saisie existante s'ouvre sur une fiche en cartes (Heures, Personne, Déménagement et remarque) avec « Modifier » ; la flèche retour propose d'enregistrer ou non.
- **Employés** (menu → Équipe → Employés, entre Planning et Heures) : liste des employés (actifs, puis inactifs) et une fiche par personne : nom, fonction, mobile (Appeler, WhatsApp), e-mail, date d'entrée, actif ou non (un inactif n'est plus proposé pour les heures, ses heures passées restent). **Documents** joints à chaque employé : contrat, assurance, fiche de salaire ou autre, avec titre et date facultatifs (PDF ou photo, 15 Mo au plus), ouverts d'un toucher, filtrés par type, supprimables. Les documents sont **réservés au patron** (règle d'accès en base, stockage privé `employee-docs`, liens d'ouverture valables 5 minutes) ; un employé connecté voit la liste sans les documents et ne modifie rien. Un employé qui a des documents ne peut pas être retiré de la liste (les supprimer d'abord, ou le désactiver). Les fichiers ne font pas partie de l'export JSON : ils restent dans Supabase → Storage → employee-docs. Migration `20270105090000_employee_documents.sql`. La liste remplace l'ancienne carte Réglages → Équipe. La fiche est en cartes : **Coordonnées** (appel, e-mail, WhatsApp, statut, date d'entrée ; « Modifier » puis « Terminé » enregistre), **Heures** (semaine et mois en cours, 5 dernières saisies), **Documents** ; la flèche retour propose d'enregistrer une modification en cours.
- **Export comptable** (menu → Export comptable) : période au choix, CSV des factures, CSV des dépenses, CSV des heures (heures décimales et total par employé, pour la paie), et ZIP des photos des tickets (nommées date_catégorie_fournisseur_montant.jpg, avec la liste des dépenses).
- **Paramètres** (modifiables par le patron seulement) : entreprise, logo, TVA ; **devis et relances** (délais, messages, conditions) ; **prestations** (catalogue et cartons avec leurs prix, onglet à part) ; **catégories de dépenses**, **facturation** (IBAN ou QR-IBAN, titulaire et adresse du compte, délai de paiement, pied de facture, messages d'envoi et de rappel). Export et import JSON (l'import accepte aussi les fichiers de l'ancienne version).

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
npm run test:notify     # Edge Function « notify » (Deno + PostgREST + faux service push qui déchiffre)
npm run test:demande    # Edge Function « demande » (formulaire du site : origine, robots, limites, notification)
```

Vérification de la RLS sur le **vrai** projet (clé anon, sans session : rien ne doit être lisible) :

```bash
npm run check:rls
```

### Base Supabase locale (sur votre PC)

Une vraie stack Supabase (PostgreSQL, Auth, API, Studio) tourne sur le PC, dans Docker.
Elle est séparée de la base de production : on peut tout casser et tout recréer.

Prérequis : [Docker Desktop](https://www.docker.com/products/docker-desktop/) installé et lancé
(Windows : avec WSL 2). La CLI Supabase est déjà dans les dépendances (`npm install`).

```bash
npm run db:start   # 1re fois : télécharge les images (quelques minutes), applique les migrations et seed.sql
npm run dev        # l'app utilise la base locale (http://localhost:5173)
```

`npm run db:start` écrit `.env.development.local` (URL et clé anon **locales**, non versionnées).
Tant que ce fichier existe, `npm run dev` se connecte à la base locale ; supprimez-le pour revenir
au mode démo. Il n'a aucun effet sur `npm run build` ni sur Vercel.

Comptes de test (créés par `supabase/seed.sql`) :

| E-mail | Mot de passe | Rôle |
| --- | --- | --- |
| patron@ginier.local | ginier-dev | patron (owner) |
| employe@ginier.local | ginier-dev | employé (staff) |

Le seed ajoute aussi 3 clients et 5 devis fictifs (brouillon, envoyé, relancé, accepté, refusé).

| Commande | Effet |
| --- | --- |
| `npm run db:status` | adresses et clés locales |
| `npm run db:reset` | **efface la base locale**, rejoue les migrations puis le seed |
| `npm run db:stop` | arrête les conteneurs (les données sont conservées) |
| `npm run db:env` | réécrit `.env.development.local` |

Studio (gérer les tables à la souris) : http://127.0.0.1:54323. Les e-mails envoyés par Auth
(mot de passe oublié…) arrivent dans Mailpit : http://127.0.0.1:54324.

Nouvelle migration : `npx supabase migration new nom_du_changement`, écrire le SQL (relançable),
puis `npm run db:reset` pour la tester. Le même fichier sera ensuite lancé sur la production.

Edge Function de relance en local : créer `supabase/functions/.env` (non versionné) avec
`CRON_SECRET=…` et, pour un vrai envoi, `RESEND_API_KEY=…` et `REMINDER_FROM=…`, puis
`npx supabase functions serve reminders` et appeler
`curl -X POST "http://127.0.0.1:54321/functions/v1/reminders?dry=1" -H "x-cron-secret: …"`.

### Structure

```
supabase/
  migrations/     schéma, RLS, fonctions SQL (relançables sans erreur)
  functions/      Edge Functions (Deno) : notify (notifications push), demande (formulaire du site),
                  reminders (retirée) + règles partagées (_shared)
  config.jsonc    configuration de la stack locale (npm run db:start)
  seed.sql        comptes et données de test, base locale uniquement
  install_all.sql toutes les migrations en un fichier (généré : npm run db:bundle)
  setup_owner.sql ajout du patron dans members (à lancer une fois)
  cron_notify.sql tâche quotidienne des notifications push
  dashboard/      notify.ts et demande.ts : chaque fonction en un fichier, à coller dans l'éditeur Supabase (npm run push:bundle)
  cron_reminders.sql ancienne relance auto par e-mail (à ne plus lancer)
  tests/          simulation Supabase + tests RLS pour PostgreSQL local
src/
  data/       couche de données : interface commune, version Supabase, version démo,
              connexion, import, hooks React
  lib/        logique pure testée : formats CHF/dates, totaux, TVA, arrondi 0.05,
              numérotation, messages, téléphones wa.me, relances
  pages/      écrans : accueil, devis, factures, dépenses, plus (clients, export, paramètres par thème)
  components/ composants d'interface
  pdf/        PDF du devis et de la facture, bulletin QR (qrBill.ts : SVG swissqrbill → formes react-pdf)
scripts/icons.mjs   régénère les icônes PNG et le logo PDF à partir de public/icone.svg et logo.svg
```

### Logo, mascotte et icônes

Images officielles reprises de ginier-co.ch (`/assets/logo.svg` et `/assets/mascotte.svg`), vert `#01432E` :

| Fichier | Utilisation |
| --- | --- |
| `public/logo.svg` | logo par défaut du PDF (via `src/assets/logo.png`), aperçu dans Paramètres |
| `public/logo-creme.svg` | en-tête de l'app et écran de connexion (sur fond vert) |
| `public/mascotte-creme.svg` | écran de connexion et de chargement |
| `public/mascotte.svg` | original, non modifié |
| `public/icone.svg` | personnage seul (sans bulle, fleur ni étoiles) : onglet du navigateur et base des icônes |

Les versions `-creme` sont les mêmes fichiers avec la couleur `#FBF8F3`. Après une modification de
`icone.svg` ou `logo.svg`, régénérez les PNG (icônes PWA, icône iPhone, logo du PDF) :

```bash
node scripts/icons.mjs
```

Le script a besoin de Playwright et de Chromium. Un autre logo pour le PDF peut être choisi dans Paramètres.

## Déploiement

**Vérifier ce qui est installé** : coller [`supabase/verifier_installation.sql`](supabase/verifier_installation.sql) dans SQL Editor ; il ne modifie rien et liste chaque migration (et la tâche du matin) avec « ✓ fait » ou « ✗ à lancer ». Chaque Edge Function répond à un simple GET avec sa version (empreinte du code, aussi dans `src/lib/functionVersions.ts`, régénérée par `npm run push:bundle`).

### 1. Supabase

1. Créer un projet en **région UE** (Francfort ou Zurich si proposé).
2. Lancer les migrations de `supabase/migrations/`, dans l'ordre :
   - avec la CLI : `supabase link --project-ref <ref>` puis `supabase db push` ;
   - ou en copiant **`supabase/install_all.sql`** (toutes les migrations en un fichier) dans **SQL Editor** → Run.
     Ce fichier est généré par `npm run db:bundle` : le regénérer après chaque nouvelle migration.

   Elles peuvent être relancées sans erreur. Si une ancienne table `quotes(data jsonb)` existe, elle est
   **renommée** `quotes_legacy` (rien n'est supprimé).
3. **Authentication → Sign In / Providers → Email** : désactiver « Allow new users to sign up ».
4. **Authentication → Users → Add user** : créer le compte du patron (cocher « Auto Confirm User »).
5. Dans **SQL Editor**, lancer `supabase/setup_owner.sql` après avoir remplacé l'e-mail et le nom.
6. Vérifier : `npm run check:rls` (avec `.env.local` rempli).
7. Dans l'app : **Paramètres → Facturation**, saisir l'IBAN (ou le QR-IBAN fourni par la banque), le titulaire
   et l'adresse du compte. Sans eux, une facture ne peut pas être émise.

**Mise à jour d'une base existante** : lancer seulement les nouvelles migrations dans SQL Editor, dans l'ordre
(phase 3 : `20261221090000_invoices.sql` ; dépenses : `20261222090000_expenses.sql`, qui crée aussi le stockage
privé `receipts` des photos de tickets ; planning et heures : `20261223090000_planning_hours.sql`, qui ajoute
l'heure du rendez-vous aux devis et crée la table `work_entries` ; verrou des devis : `20261224090000_quote_lock.sql` ; référence mois/année : `20261225090000_reference_month.sql` ; adresses structurées : `20261230090000_structured_address.sql`, qui ajoute NPA, ville et pays aux devis et aux clients), ou `supabase db push`. Relancer
`install_all.sql` en entier fonctionne aussi : toutes les migrations sont relançables sans erreur et ne suppriment rien.

L'offre gratuite suffit pour tester. Pour l'usage réel, il faut l'offre Pro : un projet gratuit est mis
en pause après une semaine sans activité et n'a pas de sauvegarde automatique. En attendant, exportez régulièrement (Paramètres → Exporter).

### 1 bis. Relance automatique par e-mail (retirée)

L'option n'est plus dans l'app depuis la v0.8.2 et l'app la désactive à l'ouverture des Paramètres.
Ne déployez pas la fonction `reminders` ni `supabase/cron_reminders.sql`. Si vous l'aviez fait, vous pouvez
supprimer la tâche planifiée dans Supabase (Database → Cron).

### 1 ter. Notifications push

Tout se fait dans le navigateur, sans le projet sur un ordinateur. Aucun e-mail n'est envoyé : les notifications
arrivent uniquement dans l'app installée sur l'écran d'accueil.

1. **Migrations** : lancer `20261226090000_push.sql` puis `20261227090000_reopen_guard.sql` dans le SQL Editor.
2. **Secrets** : dans l'app (connecté en patron), Réglages → Notifications → « Mise en route du serveur » →
   « Générer les secrets » (carte cachée pour l'instant, les notifications étant en place : la réafficher en passant
   `SHOW_PUSH_SETUP` à `true` dans `src/pages/Settings.tsx`). Copier les 4 valeurs dans Supabase → Edge Functions → Secrets (nom et valeur) :
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`https://ginier-co.ch`, simple identifiant exigé par Apple),
   `CRON_SECRET`. Garder `CRON_SECRET` sous la main pour l'étape 4. La clé privée ne va nulle part ailleurs.
3. **Fonction** : Supabase → Edge Functions → « Deploy a new function » → « Via Editor ». Nom : `notify`.
   Remplacer tout le code par le contenu de [`supabase/dashboard/notify.ts`](supabase/dashboard/notify.ts)
   (sur GitHub : bouton « Copy raw file »). **Avant « Deploy function »**, remplacer le nom proposé par l'éditeur
   (ex. `hyper-action`) par `notify` : le nom ne se change plus ensuite (il faudrait supprimer et recréer la fonction).
   Test : `https://<ref>.supabase.co/functions/v1/notify` doit afficher `{"publicKey": "…"}`. Ensuite, dans la fonction → Details (ou Settings),
   **désactiver « Enforce JWT verification »** et enregistrer : la tâche du matin est protégée par `CRON_SECRET`,
   et l'essai vérifie le compte connecté.
4. **Tâche du matin** : ouvrir `supabase/cron_notify.sql`, remplacer `VOTRE_REF` (référence du projet, dans l'adresse
   `https://VOTRE_REF.supabase.co`) et `COLLER_ICI` (valeur de `CRON_SECRET`), sans chevrons, puis le lancer dans le
   SQL Editor (chaque matin vers 7 h 45). Le contrôle « dry-run » est en commentaire à la fin du fichier.
5. **iPhone** : ouvrir l'app depuis l'écran d'accueil → Réglages → Notifications → « Activer les notifications »,
   accepter, puis « Envoyer un essai ». Chaque personne active les notifications sur ses propres appareils.

Avec la Supabase CLI (facultatif) : `npm run push:keys` pour les clés,
`npx supabase functions deploy notify --no-verify-jwt` pour la fonction. Après une modification de
`supabase/functions/notify` ou `_shared`, régénérer le fichier à coller avec `npm run push:bundle`.

Contrôle sans rien envoyer :

```bash
curl -X POST "https://<ref>.supabase.co/functions/v1/notify?dry=1" -H "x-cron-secret: <CRON_SECRET>"
```

### 1 quater. Demandes (formulaire du site et formulaire par lien)

Voir [docs/site-formulaire.md](docs/site-formulaire.md) : migrations `20261228090000_requests.sql` et
`20261229090000_request_links.sql`, fonction `demande`
(fichier [`supabase/dashboard/demande.ts`](supabase/dashboard/demande.ts), JWT désactivé), puis quelques lignes à
ajouter dans `site.js` du site.

### 2. Vercel

1. Importer le repo GitHub `Nono2605/devis` (framework Vite détecté automatiquement).
2. Variables d'environnement : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`
   (Supabase → Project Settings → API ; la clé « anon » / « publishable », **jamais** la clé « service_role »).
3. Domaine optionnel `devis.ginier-co.ch` (CNAME chez Infomaniak).

### 3. Reprendre les devis de la phase 0

Sur l'appareil où l'ancienne version a servi : Paramètres → Exporter (ancienne version), puis dans la nouvelle,
une fois connecté : Paramètres → Importer un export. Les clients sont dédoublonnés (téléphone, puis e-mail) et la
numérotation reprend après le plus grand numéro importé.

### 4. Vérifier le bulletin QR

Avant d'envoyer la première vraie facture : émettre une facture de test, ouvrir le PDF et scanner le bulletin
avec l'app de la banque (paiement par QR-facture). L'IBAN, le titulaire, le montant et la référence doivent
s'afficher correctement. Une facture de test émise ne peut plus être supprimée : l'annuler par un avoir.

### 5. iPhone

Safari → Partager → « Sur l'écran d'accueil ».

**Mises à jour** : l'app installée cherche une nouvelle version à chaque retour dans l'app (et toutes les 30 minutes).
Quand une version est prête, elle s'applique au retour suivant dans l'app, ou tout de suite avec le bouton
« Mettre à jour » du bandeau. La version installée s'affiche en bas du menu (« v0.7.4 »). Si l'iPhone reste bloqué
sur une ancienne version : fermer complètement l'app (balayer vers le haut dans le sélecteur d'apps) et la rouvrir.
