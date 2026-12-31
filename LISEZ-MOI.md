# Plateforme ASCo + ICC 2027 — Société Algérienne de Cosmétologie

Un seul site regroupe le portail de la société et tout le congrès, avec une base de données commune :

| Adresse | Contenu |
|---|---|
| `/` | **Portail ASCo** : la société, événements, formations, adhésion, espace membre, annuaire, documentation, actualités. Le congrès ICC 2027 apparaît en première vue |
| `/#/admin` | **Administration du portail** : contenus, membres et demandes d'adhésion, paiements, inscriptions aux formations, certificats, messages, newsletter, rôles, sauvegarde, et module **Congrès ICC 2027** |
| `/icc` | Site du congrès : programme public, inscription en ligne, badges, sponsors (`/icc#sponsors`) |
| `/icc#admin` | Administration du programme : constructeur, inscriptions, jury posters, attestations, sponsors, logistique des intervenants |
| `/soumission` | Appel à communications et administration du comité scientifique |

Les anciennes adresses du congrès (`/#inscription`, `/?attestation=…`, QR codes des badges et des sessions) sont redirigées automatiquement vers `/icc`.

## Revue scientifique GRACE (portail)

- Page publique `#/revue` (menu Documentation) : présentation de la revue, ISSN, lien ASJP, articles par numéro avec recherche, filtre par type et par mot-clé, résumé dépliable, boutons « Lire sur ASJP », PDF et DOI. Chaque article a sa fiche (`#/revue/<id>`) avec résumé / abstract, mots-clés, référence à citer et balises Google Scholar.
- Administration › Revue scientifique GRACE (admin et responsable communication) : configuration de la revue (nom, ISSN, e-ISSN, page ASJP, lien de soumission, instructions aux auteurs, rédacteur en chef, couverture) et articles (titre FR/EN, auteurs, affiliations, type, volume, numéro, année, pages, DOI, lien ASJP, résumé, abstract, mots-clés, keywords, PDF facultatif). Import Excel / CSV avec modèle fourni.

## Trésorerie et bilan moral (portail)

- Deux nouveaux rôles dans « Utilisateurs et rôles » : **Trésorier** et **Secrétaire général**. La trésorerie n'est visible que du trésorier et du super admin (le serveur la retire pour tous les autres comptes, y compris « Admin ASCo »). Le bilan moral est réservé au secrétaire général et au super admin.
- **Trésorerie** : recettes (sponsoring, inscriptions, adhésions…) et dépenses (catégories, prestataires et moyens de paiement configurables), date, n° de chèque, banque, référence, n° de facture, lien avec un événement, facture / reçu, copie du chèque et autres documents à joindre. Import des encaissements déjà enregistrés (cotisations, packs entreprise, sponsors et inscriptions réglés du congrès).
- **Tableau de bord** : solde, recettes, dépenses, résultat, dépenses sans pièce, graphiques par mois, catégorie, événement, moyen de paiement, prestataire, payeur.
- **Bilan financier** sur une période (ou un événement) : PDF (avec les factures et chèques scannés en annexe), Word, et archive ZIP des pièces numérotées PJ-001…
- **Bilan moral** : rapport d'activité sur une période (vie associative, activités, congrès, communication, partenaires, bureau) avec textes d'introduction, faits marquants et perspectives ; PDF ou Word.

## Administration du congrès : menu principal et prospection des sponsors

- À la connexion, un **menu principal** présente toutes les rubriques en tuiles (Programme, Participants, Partenaires, Pilotage). En haut de chaque page : « ← Menu principal », le fil d'Ariane, « ‹ précédent / suivant › » et une liste « Aller à… ». Le bouton Retour du navigateur fonctionne entre les rubriques.
- **Sponsors › Prospection** : liste des sponsors potentiels (saisie ou import Excel/CSV), personnes à contacter (e-mail, téléphone, lien WhatsApp direct), état du contact (Non contacté, À recontacter, Contacté, En discussion, Accord de principe, Sponsor confirmé, Refus), priorité, responsable, montant visé et montant accordé.
- **Journal des échanges** (appel, WhatsApp, e-mail, réunion, visite…) avec date, heure, résumé, nouvel état et date de la suite ; « Créer la fiche sponsor » transforme un accord en sponsor (devis et contrat).
- **Agenda des contacts** : calendrier mensuel, liste « À venir et en retard », export .ics vers Google Agenda / Outlook / iPhone.
- **Statistiques** : entonnoir, taux de conversion, montants visés / accordés / confirmés / encaissés, répartition par palier, secteur, responsable, mois et canal ; export Excel (prospects, contacts, journal).

## Application installable et notifications

- Le portail s'installe comme une application (téléphone, tablette, ordinateur) : bouton « 📲 Installer l'app » en haut de page et bandeau sous le congrès sur l'accueil. Sur iPhone, la marche à suivre (Partager › Sur l'écran d'accueil) s'affiche.
- « 🔔 Notifications » abonne l'appareil. Une notification part automatiquement à chaque nouvelle actualité ou nouvel événement publié ; l'équipe peut aussi envoyer un message libre depuis Administration › Notifications.
- Rien à configurer : les clés de notification (VAPID) sont créées automatiquement et gardées dans la base. Facultatif : `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`.

## Portail ASCo : administration et connexion unique

- **Première connexion** : `/#/connexion`, identifiant `admin`, mot de passe = `ADMIN_PASSWORD` (le même que celui du congrès). À cette première connexion, la base du portail est créée avec le contenu de départ (pages, événements, actualités…), sans aucun compte ni membre fictif.
- Créez ensuite les comptes de l'équipe dans **Utilisateurs et rôles** (admin, formation, événements, communication). Le mot de passe temporaire s'affiche une seule fois.
- Module **Congrès ICC 2027** : chiffres en direct (inscrits, réglés, présents, résumés par décision, sponsoring engagé et confirmé), boutons **Ouvrir** qui entrent dans les administrations du programme et des résumés **sans ressaisir le mot de passe** (super admin, admin, responsable événements), et formulaire pour modifier la rubrique du congrès affichée sur le portail (dates, intitulé, bandeau d'annonce, thématiques, périodes de sponsoring, affichage en page d'accueil).
- Ce que les visiteurs enregistrent directement dans la base : messages de contact, inscriptions à la newsletter, création de compte membre, demandes d'adhésion (avec justificatif), inscriptions aux formations et événements. Les membres voient leurs données ; l'équipe voit selon son rôle ; les droits sont vérifiés par le serveur.
- Mots de passe hachés côté serveur (scrypt), jamais renvoyés au navigateur. Images et fichiers déposés stockés à part dans la base.
- Variable facultative `ADMIN_EMAIL` : identifiant de connexion du super admin à la place de `admin`.
- Ouvert seul (sans serveur), `index.html` fonctionne en démonstration dans le navigateur.

Les deux administrations utilisent le **même mot de passe** (`ADMIN_PASSWORD`).
Un résumé accepté s'importe directement dans le programme (onglet Sessions › Importer par référence, ex. `ICC27-0012`), sans aucune liaison à configurer.

## Installation (une fois, environ 15 minutes)

1. **GitHub** : créez un dépôt vide (par ex. `ICC27-2027`), puis « Add file › Upload files » et glissez **le contenu** du zip (pas le dossier) à la racine. Validez.
2. **Vercel** : « Add New › Project », importez ce dépôt, cliquez sur « Deploy » sans rien changer.
3. **Base de données** : dans le projet Vercel › Storage › « Create Database » › **Upstash for Redis** › connectez-la au projet. Les variables `KV_REST_API_URL` et `KV_REST_API_TOKEN` s'ajoutent seules.
4. **Variables** : projet › Settings › Environment Variables. Ajoutez :

   | Variable | Valeur |
   |---|---|
   | `ADMIN_PASSWORD` | mot de passe de l'administration (à choisir) |
   | `SESSION_SECRET` | une longue phrase au hasard |
   | `SMTP_HOST` | `smtp.gmail.com` |
   | `SMTP_PORT` | `465` |
   | `SMTP_USER` | l'adresse Gmail dédiée au congrès |
   | `SMTP_PASS` | le **mot de passe d'application** Gmail (16 lettres — Compte Google › Sécurité › Validation en deux étapes › Mots de passe des applications) |
   | `MAIL_FROM` | `ICC 2027 <adresse Gmail dédiée>` |

5. **Redéployez** : Deployments › ⋯ › Redeploy. C'est en ligne.

Vérification : ouvrez `https://votre-site/api` puis `https://votre-site/api/resumes` — les deux doivent répondre `"ok": true` et `"db": true`.

## À personnaliser

- **Charte** : reprise de l'affiche ICC 2027 (aubergine #2B0F3F, prune #8F267A, or #D9A65B, lilas #E7CCE2, police Rubik) et du logo ASCo officiel. Pour changer un logo, remplacez le fichier de `assets/` en gardant le même nom :
  `logo-2icc.png` (logo du congrès), `logo-asco.png` (logo ASCo en couleur, format horizontal),
  `logo-asco-blanc.png` (même logo en blanc, pour les fonds mauve), `logo-asco-symbole.png` (symbole seul, carré),
  et les icônes de `assets/app/`. Les attestations, le PDF du programme et les badges les reprennent automatiquement.
- **Couleurs** : variables en tête de `index.html` et `soumission.html` (`--fap`, `--navy`, `--royal`, `--banner`…).
- **Sponsoring** : catalogue repris du fichier de la plateforme de sponsoring (4 périodes avec coefficient, options stand / logo / symposium / atelier / smart badges avec prix par période, paliers OLEA, LAVANDULA, CENTELLA, ARTEMISIA, OPUNTIA). Modifiable dans Administration › Sponsors › Catalogue et tarifs, ou en réimportant un nouveau fichier JSON.
- **Congrès** (nom, dates, salles, thèmes) : Administration › Configuration. **Résumés** (date limite, thématiques, modèles d'e-mails) : /soumission › Administration › Paramètres.
- **Tarifs d'inscription** : Administration › Inscriptions › Réglages (la grille livrée est provisoire).
- **Signature des attestations** : Administration › Attestations (par défaut : Pr Younes Zebbiche, Président de la Société Algérienne de Cosmétologie).
- Lieu : seule la ville (« Alger ») est affichée ; le champ « Lieu » de la configuration est laissé vide volontairement.

## Mode démonstration

Dans `config.js`, mettez `""` aux deux adresses : tout fonctionne dans le navigateur avec des données fictives (mot de passe `icc2027`), sans base ni e-mails.

## Site bilingue (français / anglais)

- Bouton **FR · EN** en haut à droite des deux pages. La langue est mémorisée ; elle suit sinon celle du navigateur (français par défaut pour le français et l'arabe).
- Liens directs : ajoutez `?lang=en` ou `?lang=fr` à l'adresse (ex. `https://votre-site/soumission?lang=en` pour un mailing international).
- Sont traduits : programme public, inscription, badge, vérification des attestations, soumission / suivi / contact, formulaire du comité, page des évaluateurs, messages d'erreur. L'administration reste en français.
- Les contenus saisis (titres des sessions, noms) s'affichent tels quels ; les thématiques par défaut sont traduites.
- Les e-mails, attestations et PDF restent en français.
- Pour corriger ou ajouter une traduction : fichier `i18n-en.js`, une ligne `"texte français": "English text"`.


## Bilan moral — constructeur de rapport d'activités
Admin → Gestion → **Bilan moral** (secrétaire général et super admin).
1. Page de garde : titre, sous-titre, période, destinataires, lieu, deux signataires.
2. Activités organisées : tous les événements du site sur la période (congrès, formations, webinaires, ateliers…) avec case à cocher ; titre, contenu, photo (couverture/album ou import) et nombre de participants repris du site et modifiables.
3. Participation à d'autres événements (ajout manuel : lieu, organisateur, représentants, photo).
4. Productions : documents, guides, recommandations, publications, articles GRACE du site à cocher, plus ajouts manuels.
5. Autres activités (ajout libre).
6. Textes : mot du président, introduction, faits marquants, perspectives, conclusion.
7. Génération PDF (page de garde, sommaire paginé, chapitres numérotés, photos) ou Word (.doc avec photos intégrées, modifiable).
Le brouillon est enregistré dans la base et repris à la prochaine connexion.


## Inscriptions payantes, comptes et certificats (mise à jour)
- **Paiement des formations** : à l'inscription, la place est réservée puis les instructions de paiement s'affichent (texte modifiable dans Paramètres → « Paiement des formations »). Le participant déclare son paiement (mode, référence, date, justificatif) depuis « Mes inscriptions ». Statuts : Non payé, Paiement en cours, Payé, Exonéré, Remboursé, Gratuit. Dans Admin → Inscriptions : colonne et filtre Paiement, montants encaissés et restant dus, fiche Paiement (justificatif), exports avec le statut de paiement. Le serveur empêche un participant de se déclarer « Payé ».
- Les certificats groupés ne sont émis qu'aux présents en règle (payé, exonéré ou gratuit).
- **Création de compte** : tous les champs sont obligatoires (titre, prénom, nom, e-mail, téléphone, WhatsApp oui/non, wilaya, profession, établissement, mot de passe).
- **Noms** : prénoms et noms enregistrés et affichés avec une majuscule en début de mot (Amina Ben-Ali), y compris dans le congrès.
- **Signatures** : certificats signés par le Président (même signataire que les attestations du congrès, modifiable dans Paramètres avec une signature scannée facultative) et par le formateur (nom, qualité et signature scannée dans la fiche de la formation).

## Mise à jour : slogan, ajout manuel, globe, traduction automatique
- Slogan officiel partout : « Former, informer pour transformer » (l'ancien texte est corrigé automatiquement en base à la première connexion du super admin).
- Admin → Inscriptions → **+ Ajouter un participant** : inscrire à une formation toute personne ayant un compte (membre à jour, demandeur d'adhésion, compte simple), avec recherche, tarif membre calculé, statut de paiement et notification.
- Globe de la page d'accueil : carte du monde en fins pointillés, Alger en doré.
- **Traduction automatique** : dans tous les champs FR / EN / AR de l'admin, le texte français est traduit automatiquement vers l'anglais et l'arabe quand ces champs sont vides ; le bouton « Traduire depuis le français » retraduit à la demande. Les traductions restent modifiables et une correction manuelle n'est jamais écrasée automatiquement.
  Service utilisé : MyMemory (gratuit, sans configuration, quota limité). Pour une meilleure qualité, ajoutez dans Vercel `DEEPL_API_KEY` (DeepL, offre gratuite possible) ou `GOOGLE_TRANSLATE_KEY`. `TRANSLATE_EMAIL` (facultatif) augmente le quota MyMemory.

- Boutons de traduction sous chaque champ FR / EN / AR : **→ Anglais**, **→ العربية**, **Les deux**, et **Google Traduction ↗** (ouvre le texte dans Google Traduction). Ordre des services : clé DeepL ou Google configurée dans Vercel (serveur), sinon Google Traduction directement depuis le navigateur, sinon MyMemory.

## Messagerie e-mail du portail (Admin → Communication → Messagerie e-mail)
Accès : super admin, admin, secrétaire général, responsable communication.
- **Envoyer** : choisir un modèle, un public (tous les comptes, membres à jour, demandeurs d'adhésion, en attente de paiement, adhésions expirées, comptes sans adhésion, comptes créés par l'ASCo jamais activés, inscrits à une formation, sélection manuelle), modifier le texte, aperçu, test vers son propre compte, envoi par lots de 25.
- **Modèles** : 15 modèles prêts (bienvenue, demande d'adhésion + modalités de paiement, finalisation, paiement reçu, adhésion validée, refus, relance, renouvellement, invitation à adhérer, activation de compte, mot de passe oublié, inscription à une formation, paiement de formation reçu, rappel de formation, message libre), modifiables, réinitialisables ; création de modèles personnels. Variables : {{prenom}}, {{nom}}, {{titre}}, {{numero_membre}}, {{categorie}}, {{instructions_paiement}}, {{tarifs_adhesion}}, {{formation}}, {{paiement_formation}}, {{lien_espace}}, {{lien_activation}}…
- **Envois automatiques** (une seule fois par personne et par étape, activables/désactivables) : création de compte, envoi d'une demande d'adhésion (modalités de paiement), demande de paiement, paiement à vérifier, adhésion validée, refus, invitation, mot de passe oublié, inscription à une formation, paiement de formation validé.
- **Historique** des 500 derniers envois, avec les échecs.
- **Personne ajoutée manuellement** : à la création d'un membre (Admin → Membres → Créer un membre), un e-mail d'activation part automatiquement ; la personne choisit son mot de passe et peut corriger son adresse e-mail (lien valable 14 jours, utilisable une fois). Le lien est aussi affiché pour être copié ou envoyé par WhatsApp. Boutons « Inviter / Relancer l'invitation » et « E-mail » dans la liste des membres.
- **Mot de passe oublié ?** sur la page de connexion (lien valable 2 heures).
Configuration : les mêmes variables Vercel que pour le congrès — `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` (ou `RESEND_API_KEY` + `MAIL_FROM`), `MAIL_REPLY_TO` facultatif ; `SITE_URL` facultatif (adresse utilisée dans les liens, par défaut l'adresse du site).
- Slogan unique partout : « Former, informer pour transformer » (EN : « Train, inform to transform » ; AR : « نُكوِّن، نُعلِم لنُغيِّر ») ; les anciennes formulations enregistrées en base sont corrigées automatiquement.
- Historique des e-mails par personne : colonne « E-mails envoyés » dans Demandes d'adhésion et Membres, pastille ✉ dans Inscriptions (nombre, type : Adhésion / Compte / Formation / Message, date du dernier envoi). Un clic ouvre l'historique complet (objet, date, auteur, texte envoyé) et permet d'écrire un nouvel e-mail.

## Mise à jour du 30 décembre
- Page d'accueil : le portail ASCo s'affiche en premier ; la rubrique du congrès vient ensuite.
- Congrès (/icc) et soumission des résumés : bouton « ← Portail ASCo ».
- Tableau de bord : nombre d'applications installées (et détail par appareil / ouvertures dans Admin → Notifications). Chaque appareil est compté une fois.
- Adhésion individuelle : le membre dépose son justificatif de paiement (photo ou PDF, 3 Mo) dans Mon espace → Adhésion ; la demande passe en « Paiement à vérifier », un e-mail automatique part. L'admin voit « 📎 Paiement » juste avant « Traiter », et le justificatif dans la fenêtre Traiter.
- Exonération (Traiter → « Exonérer ») : membre du bureau, invité d'honneur, membre actif, membre fondateur, partenaire institutionnel ou autre motif ; l'adhésion est validée sans paiement (numéro et carte).
- Adhésion entreprise : lien de suivi personnel affiché après l'envoi du dossier (instructions de paiement + dépôt du justificatif) ; l'admin peut régénérer et envoyer ce lien (e-mail / WhatsApp), voir le justificatif et exonérer.
- Événements : champ « Photos de l'événement » (plusieurs photos avec légendes), affichées sur la page de l'événement avec visionneuse.
- Utilisateurs et rôles : le super admin coche/décoche la matrice des permissions ; appliqué aussi par le serveur ; bouton « Rétablir la matrice d'origine ».

## Portail sponsors (/icc#sponsors) — comptes, plan des stands, contrat
1. Le sponsor **crée son compte** (entreprise, contact, e-mail, mot de passe) puis se connecte (mot de passe oublié par e-mail).
2. **Composition** : palier (OLEA → OPUNTIA) ou sur mesure ; il valide.
3. **Emplacement** : plan interactif du hall et du couloir (52 stands de 3 × 2 m, fichier `assets/plan-stands.svg`). Le nombre de stands à choisir découle de la surface (6 m² par stand). Plusieurs stands doivent être reliés : côte à côte, en vis-à-vis ou en angle. Les stands déjà réservés sont grisés ; la réservation est vérifiée par le serveur (pas de double réservation).
4. **Contrat** : le sponsor complète raison sociale, forme juridique, adresse, RC, NIF, signataire, puis télécharge le contrat PDF prérempli (numéro de contrat, palier, prestations, stands, montant en chiffres et en lettres, articles du modèle de contrat).
Administration → Sponsors → **Plan des stands** : vue d'ensemble (disponibles, attribués, bloqués), noms des sponsors sur le plan, clic sur un stand pour l'attribuer, le libérer ou le bloquer ; tableau « stands demandés / attribués » par sponsor. Les dossiers « Confirmée », « Payée » ou « Annulée » ne sont plus modifiables par le sponsor.
- **Choix des stands ON/OFF par sponsor** (Admin → Sponsors → Plan des stands, colonne « Choix en ligne ») : OFF par défaut pour chaque nouveau sponsor ; le sponsor voit alors « Le choix de votre stand vous sera communiqué dans les plus brefs délais » et peut déjà télécharger son contrat (emplacement « à attribuer » ou celui attribué par l'admin). ON : il choisit lui-même ses stands sur le plan.
- **Application** : depuis le congrès aussi, c'est l'application ASCo qui s'installe (le congrès est accessible depuis son menu). **Notifications activées par défaut** : abonnement automatique si le navigateur les autorise déjà, sinon la demande d'autorisation s'affiche au premier clic (une seule fois).

## Points fidélité (Admin → Membres → Points fidélité ; Espace membre → Mes points)
- **Gains** (configurables) : création du compte 50, adhésion validée 200, renouvellement 150, inscription confirmée selon le type (congrès 300, formation 100, atelier 80, journée 60, conférence 50, table ronde 40, webinaire 30), présence +50. Chaque événement peut avoir sa propre valeur (champ « Points fidélité » de la fiche). Les inscriptions payantes ne rapportent des points qu'une fois réglées. Le calcul est automatique et rétroactif.
- **Niveaux** (selon les points cumulés, jamais diminués) : Membre 0, Bronze 500, Argent 1 500, Or 3 000, Platine 6 000, avec leurs avantages.
- **Avantages échangeables** : webinaire offert 300, guide imprimé 400, -20 % sur une formation 500, formation offerte 1 200, cotisation à -50 % 1 500, congrès offert 3 000. Le membre clique « Utiliser » : les points sont déduits du solde ; l'admin accorde ou refuse (points rendus) dans « Demandes d'avantages ». Le serveur vérifie le solde.
- Solde et niveau affichés sur la carte de membre et dans l'espace membre (historique détaillé).
- Admin : soldes de tous les membres (export Excel/PDF), détail, ajustement manuel (+/-), configuration complète (barème, niveaux, avantages, activation) et retour à la configuration proposée.

## Mot de passe oublié et réglage de l'envoi des e-mails
- Page de connexion → « Mot de passe oublié ? » : e-mail avec un lien (2 heures, usage unique) vers la page « Choisir un nouveau mot de passe », puis connexion automatique.
- Admin → Membres → « 🔑 Mot de passe » : envoie un lien de réinitialisation (48 heures) et l'affiche pour le copier ou l'envoyer par WhatsApp, même si l'envoi d'e-mails n'est pas configuré.
- Admin → Messagerie e-mail → « Réglage de l'envoi des e-mails » : marche à suivre (Gmail + mot de passe d'application + variables Vercel) et bouton « Envoyer un e-mail de test » qui affiche l'erreur exacte en cas d'échec.

## Médiathèque
- Les albums sans vraie photo et les vidéos sans lien YouTube/Vimeo (contenu de démonstration) sont masqués aux visiteurs ; l'équipe les voit avec la mention « Démo » et un bandeau proposant d'ajouter les photos, de renseigner les liens ou de supprimer ces éléments.
- Vignettes des vidéos : image YouTube automatique.
- La visionneuse photo se ferme à chaque changement de page (elle bloquait les clics sur téléphone).
