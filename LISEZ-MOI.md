# Plateforme ICC 2027 — Société Algérienne de Cosmétologie

Un seul site regroupe tout le congrès :

| Adresse | Contenu |
|---|---|
| `/` | Programme public, inscription en ligne, badges |
| `/soumission` | Appel à communications : dépôt, suivi et évaluation des résumés |
| `/#sponsors` | Devenir sponsor : périodes, paliers, composition à la carte, demande en ligne (avec accusé de réception par e-mail) |
| `/#admin` | Administration du programme : constructeur, inscriptions, jury posters, attestations, sponsors (demandes, devis, contrats) ; la logistique (visa, billet, transfert, hôtel) est dans l'onglet Intervenants |
| `/soumission` › Administration | Comité scientifique : résumés, évaluation, décisions, bourse, e-mails |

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
