/* Dictionnaire français → anglais des pages publiques (ICC 2027). Clé = texte français affiché (espaces normalisés).
   Pour ajouter une traduction : ajoutez une ligne "texte français": "English text". */
window.I18N = window.I18N || { dict: {}, rx: [] };
(function (I) {
  var D = {
  /* ---- En-têtes, navigation ---- */
  "Programme scientifique": "Scientific programme", "Programme": "Programme", "public": "", "Soumettre": "Submit", "un résumé": " an abstract",
  "S'inscrire": "Register", "Admin": "Admin", "istration": "istration", "Administration": "Administration", "Suivi": "Track", "Contact": "Contact", "Inscription": "Registration",
  "Société Algérienne de Cosmétologie": "Algerian Society of Cosmetology", "DÉMONSTRATION · données fictives": "DEMO · sample data", "Mode démo": "Demo mode",
  "Mode démo : aucun e-mail n'est envoyé.": "Demo mode: no e-mail is sent.", "Espace": "Area", "Vues du programme": "Programme views", "Sections": "Sections",
  "Programme · ICC 2027": "Programme · ICC 2027", "ICC 2027 · Résumés": "ICC 2027 · Abstracts", "ICC 2027 · Congrès International de Cosmétologie": "ICC 2027 · International Congress of Cosmetology",
  "Soumission des résumés · ICC 2027": "Abstract submission · ICC 2027", "2e Congrès International de Cosmétologie": "2nd International Congress of Cosmetology",
  "Fermer": "Close", "Choisir": "Choose", "— choisir —": "— choose —", "Oui": "Yes", "Non": "No", "Autre": "Other", "Autre :": "Other:", "Préciser": "Specify", "Oui, préciser :": "Yes, specify:",
  "Facultatif.": "Optional.", "Votre réponse": "Your answer", "Chargement…": "Loading…", "Précédent": "Previous", "Suivant": "Next", "Gratuit": "Free",

  /* ---- Programme public ---- */
  "Programme scientifique provisoire": "Provisional scientific programme", "Programme scientifique définitif": "Final scientific programme", "Programme scientifique officiel": "Official scientific programme",
  "Programme provisoire": "Provisional programme", "Programme définitif": "Final programme",
  "Par jour": "By day", "Par salle": "By room", "Chronologique": "Timeline", "Intervenants": "Speakers", "Par thème": "By theme",
  "Rechercher un intervenant, un titre, une salle…": "Search a speaker, a title, a room…", "Tous les thèmes": "All themes", "Toutes salles": "All rooms",
  "Session scientifique": "Scientific session", "Session posters": "Poster session", "Panel scientifique": "Scientific panel", "Atelier": "Workshop", "Symposium sponsorisé": "Sponsored symposium",
  "Cérémonie / événement": "Ceremony / event", "Pause": "Break", "Conférences": "Lectures", "Panel": "Panel", "Symposium": "Symposium", "Cérémonie": "Ceremony", "Sponsorisé": "Sponsored",
  "Activité sponsorisée": "Sponsored activity", "Salle principale": "Main hall", "Session parallèle": "Parallel session", "Salle fermée": "Room closed", "Session": "Session",
  "Modération": "Chairs", "Modération / jury": "Chairs / jury", "Panélistes": "Panellists", "Animation": "Facilitators", "Intervenant": "Speaker", "Sponsor": "Sponsor",
  "Modérateur": "Chair", "Orateur": "Speaker", "Orateur (symposium)": "Symposium speaker", "Panéliste": "Panellist", "Animateur": "Facilitator", "Formateur": "Trainer", "Poster": "Poster",
  "Inauguration officielle": "Official opening", "Remise de distinctions": "Awards ceremony", "Cérémonie d'ouverture": "Opening ceremony", "Cérémonie de clôture": "Closing ceremony",
  "Pause-café ·": "Coffee break ·", "Pause-café": "Coffee break", "Déjeuner ·": "Lunch ·", "Déjeuner": "Lunch", "Déjeuner J1 + J2": "Lunch Day 1 + Day 2",
  "Discussion générale · 30 min": "General discussion · 30 min", "Programme PDF": "Programme (PDF)", "Télécharger le programme (PDF)": "Download the programme (PDF)",
  "Le programme scientifique sera publié prochainement.": "The scientific programme will be published soon.", "Aucun intervenant ne correspond à votre recherche.": "No speaker matches your search.",
  "Aucune session ne correspond à votre recherche.": "No session matches your search.", "En direct": "Live", "Maintenant": "Now", "À venir": "Upcoming", "Terminé": "Ended",
  "Merci pour votre participation": "Thank you for your participation", "Installer l'application": "Install the app", "Installer": "Install",
  "Séquence plénière et cérémonie d'ouverture — Auditorium Djamila": "Plenary sequence and opening ceremony — Auditorium Djamila", "(sans titre)": "(untitled)", "Sans titre": "Untitled",
  "Voir cette session dans le programme en ligne": "View this session in the online programme", "Voir le programme en ligne": "View the online programme", "Voir le programme": "View the programme",

  /* ---- Inscription ---- */
  "Inscription au congrès": "Congress registration", "Vos coordonnées": "Your details", "Titre": "Title", "Prénom": "First name", "Nom": "Last name", "E-mail": "E-mail", "Adresse e-mail": "E-mail address",
  "Téléphone": "Phone", "Profession": "Profession", "Établissement": "Institution", "Établissement / organisme": "Institution / organisation", "Établissement / Affiliation": "Institution / affiliation",
  "Ville / wilaya": "City / province", "Wilaya": "Province (wilaya)", "Hors Algérie": "Outside Algeria", "Autre pays (international)": "Other country (international)",
  "WhatsApp sur ce numéro": "WhatsApp on this number", "WhatsApp sur ce numéro ?": "WhatsApp on this number?", "WhatsApp (si différent)": "WhatsApp (if different)",
  "Format : 0555 12 34 56 ou +213 555 12 34 56": "Format: 0555 12 34 56 or +213 555 12 34 56", "CHU, faculté, officine, laboratoire…": "Hospital, faculty, pharmacy, laboratory…",
  "Votre catégorie d'inscription": "Your registration category", "Catégorie d'inscription": "Registration category", "Catégorie": "Category",
  "Étudiant": "Student", "Étudiant(e)": "Student", "Membre ASCo": "ASCo member", "Communicant poster": "Poster presenter", "Communicant oral": "Oral presenter", "Non membre": "Non-member",
  "Boursier (bourse ASCo retenue)": "Grant holder (ASCo grant awarded)", "Boursier": "Grant holder",
  "Formule": "Package", "Formule d'inscription": "Registration package", "Choisissez votre formule (avec ou sans déjeuner)": "Choose your package (with or without lunch)",
  "Sans déjeuner": "Without lunch", "Avec déjeuner": "With lunch", "Avec déjeuner (J1 + J2)": "With lunch (Day 1 + Day 2)", "Tarifs d'inscription": "Registration fees", "Votre tarif": "Your fee",
  "Carte d'étudiant ou de membre à présenter à l'accueil. Les communicants sont reconnus par la référence de leur résumé accepté.": "Student or member card to be shown at the desk. Presenters are identified by the reference of their accepted abstract.",
  "Le règlement se fait à l'accueil du congrès (espèces), sur présentation de votre badge. Membres ASCo et étudiants : présentez votre carte.": "Payment is made at the congress desk (cash) on presentation of your badge. ASCo members and students: please show your card.",
  "Valider mon inscription": "Confirm my registration", "Référence": "Reference", "Référence de votre résumé": "Your abstract reference",
  "Pharmacien d'officine": "Community pharmacist", "Pharmacien de l'industrie": "Industry pharmacist", "Pharmacien de l'industrie cosmétique / pharmaceutique": "Cosmetic / pharmaceutical industry pharmacist",
  "Dermatologue": "Dermatologist", "Médecin esthétique": "Aesthetic physician", "Enseignant-chercheur": "Academic / researcher", "Résident": "Resident", "Industrie cosmétique": "Cosmetic industry",
  "Autre professionnel de santé": "Other health professional", "Hospitalo-universitaire / chercheur": "Academic clinician / researcher", "Formulateur / ingénieur": "Formulator / engineer",
  "Votre inscription est enregistrée": "Your registration is confirmed", "Votre badge": "Your badge", "Chargement du badge…": "Loading badge…", "Imprimer / PDF": "Print / PDF",
  "Présentez ce badge à l'accueil, sur votre téléphone ou imprimé. Le QR code permet de vous enregistrer en quelques secondes.": "Show this badge at the desk, on your phone or printed. The QR code lets us check you in within seconds.",
  "Nouvelle inscription": "New registration", "Montant à régler": "Amount due", "Réglé": "Paid", "Inscription gratuite": "Free registration",

  /* ---- Attestation (vérification) ---- */
  "✓ Attestation authentique": "✓ Authentic certificate", "Vérification d'attestation": "Certificate verification", "Attestation non valable.": "Invalid certificate.",
  "Document": "Document", "Bénéficiaire": "Recipient", "Co-auteurs": "Co-authors", "Communication": "Presentation", "Mention": "Note", "Code de vérification": "Verification code",
  "Attestation de participation": "Certificate of attendance", "Attestation d'orateur": "Speaker certificate", "Attestation de modérateur": "Chair certificate", "Attestation de communication affichée": "Poster presentation certificate",
  "⤓ Télécharger l'attestation (PDF)": "⤓ Download the certificate (PDF)", "Génération…": "Generating…",
  "Le PDF est généré dans votre navigateur, au format A4 paysage, prêt à imprimer. Son QR code renvoie à cette page de vérification.": "The PDF is generated in your browser, A4 landscape, ready to print. Its QR code links back to this verification page.",
  "Délivrée par la Société Algérienne de Cosmétologie — 2e Congrès International de Cosmétologie. Les informations ci-dessous proviennent du programme officiel en ligne.": "Issued by the Algerian Society of Cosmetology — 2nd International Congress of Cosmetology. The information below comes from the official online programme.",

  /* ---- Comité d'organisation (formulaire) ---- */
  "Comité d'organisation": "Organising committee", "Fonction dans le comité": "Role in the committee", "Commission / pôle": "Committee / unit", "ex. Logistique, Scientifique…": "e.g. Logistics, Scientific…",
  "Photo (portrait, de face)": "Photo (portrait, facing camera)", "Choisir une photo": "Choose a photo", "Changer la photo": "Change photo", "Retirer": "Remove", "JPEG ou PNG ; elle est réduite automatiquement.": "JPEG or PNG; it is resized automatically.",
  "Remarque (facultatif)": "Comment (optional)", "Enregistrer mes informations": "Save my details",
  "Merci d'enregistrer vos coordonnées et votre photo. Elles servent à l'annuaire du comité, aux documents officiels (livret, site) et à la communication interne.": "Please save your details and photo. They are used for the committee directory, official documents (booklet, website) and internal communication.",
  "J'accepte que ces informations et ma photo soient utilisées par la Société Algérienne de Cosmétologie pour l'organisation et la communication du congrès.": "I agree that this information and my photo may be used by the Algerian Society of Cosmetology to organise and promote the congress.",
  "Président(e) du congrès": "Congress president", "Vice-président(e)": "Vice-president", "Secrétaire général(e)": "Secretary general", "Trésorier(e)": "Treasurer",
  "Président(e) du comité scientifique": "Chair of the scientific committee", "Membre du comité scientifique": "Scientific committee member", "Membre du comité d'organisation": "Organising committee member",
  "Responsable logistique": "Logistics lead", "Responsable communication": "Communication lead", "Responsable inscriptions / accueil": "Registration / welcome lead", "Responsable sponsoring": "Sponsorship lead",

  /* ---- Évaluation des posters (jury) ---- */
  "Évaluation des posters": "Poster evaluation", "Évaluateur :": "Evaluator:", "Modalités d'évaluation": "Evaluation guidelines", "Présent": "Present", "Absent": "Absent", "Note": "Score",
  "Commentaire (facultatif)": "Comment (optional)", "Aucune session posters ne vous est attribuée pour l'instant.": "No poster session has been assigned to you yet.",
  "L'évaluation est clôturée : vos notes sont affichées en lecture seule.": "Evaluation is closed: your scores are shown read-only.",

  /* ---- Soumission des résumés ---- */
  "Appel à communications": "Call for abstracts", "Appel à communications · Soumission des résumés": "Call for abstracts · Abstract submission", "Soumission d'un résumé": "Abstract submission",
  "* Indique une question obligatoire": "* Indicates a required question", "Date limite de soumission :": "Submission deadline:",
  "Le comité scientifique du ICC 2027 invite les pharmaciens, médecins, dermatologues, chercheurs, industriels, résidents et étudiants à soumettre leurs travaux pour une communication orale ou affichée (poster).": "The ICC 2027 scientific committee invites pharmacists, physicians, dermatologists, researchers, industry professionals, residents and students to submit their work for an oral or poster presentation.",
  "Auteur correspondant": "Corresponding author", "La personne qui recevra toutes les communications du comité scientifique.": "The person who will receive all communications from the scientific committee.",
  "La référence de votre soumission et la décision du comité seront envoyées à cette adresse.": "Your submission reference and the committee's decision will be sent to this address.",
  "Ce numéro est-il joignable sur WhatsApp ?": "Can this number be reached on WhatsApp?", "Statut professionnel": "Professional status",
  "Ex. : Faculté de Pharmacie d'Alger, CHU Mustapha, Laboratoire X…": "E.g.: Faculty of Pharmacy of Algiers, Mustapha University Hospital, Laboratory X…",
  "Présentation du travail": "About the work", "Informations générales sur la communication proposée.": "General information about the proposed presentation.",
  "Titre de la communication": "Presentation title", "En minuscules, sans abréviation ni point final.": "In lower case, without abbreviations or final full stop.",
  "Nature du travail": "Type of work", "Travail original": "Original research", "Cas clinique": "Case report", "Revue de la littérature / mise au point": "Literature review / update",
  "Thématique": "Topic", "Mode de présentation souhaité": "Preferred presentation", "Présentation souhaitée": "Preferred presentation", "Communication orale": "Oral presentation", "Indifférent": "No preference",
  "Auteurs": "Authors", "Affiliations": "Affiliations", "Nom et initiale du prénom, dans l'ordre, avec le numéro d'affiliation. Ex. : Benali A.¹, Haddad S.², Kaci M.¹": "Surname and first-name initial, in order, with the affiliation number. E.g.: Benali A.¹, Haddad S.², Kaci M.¹",
  "Une ligne par affiliation. Ex. : ¹ Service de pharmacie, CHU Mustapha, Alger": "One line per affiliation. E.g.: ¹ Pharmacy department, Mustapha University Hospital, Algiers",
  "Résumé": "Abstract", "Résumé structuré de 300 mots maximum (les quatre parties réunies, hors titre et auteurs). Pas de tableau, figure ni référence.": "Structured abstract of up to 300 words (all four parts together, excluding title and authors). No tables, figures or references.",
  "Introduction et objectif": "Introduction and objective", "Matériel et méthodes": "Materials and methods", "Résultats": "Results", "Conclusion": "Conclusion", "Mots-clés": "Keywords",
  "3 à 5 mots-clés séparés par des virgules.": "3 to 5 keywords separated by commas.", "Conflits d'intérêts": "Conflicts of interest", "Aucun conflit d'intérêts": "No conflict of interest",
  "Bourse de l'ASCo": "ASCo grant", "Souhaitez-vous candidater à la bourse de l'ASCo ?": "Would you like to apply for the ASCo grant?", "Lettre de motivation": "Motivation letter",
  "500 mots maximum. Présentez votre parcours, l'intérêt de votre participation au congrès et ce que cette prise en charge rendrait possible.": "500 words maximum. Describe your background, why attending the congress matters to you and what this support would make possible.",
  "Candidature déposée": "Application submitted",
  "Déclarations et engagements": "Declarations and commitments", "Engagements": "Commitments", "Dernière étape avant l'envoi.": "Last step before sending.",
  "Ce travail est original et n'a pas été présenté dans un autre congrès national.": "This work is original and has not been presented at another national congress.",
  "Tous les co-auteurs ont lu et approuvé ce résumé.": "All co-authors have read and approved this abstract.",
  "L'orateur s'engage à s'inscrire au congrès et à présenter le travail s'il est retenu.": "The presenter undertakes to register for the congress and to present the work if accepted.",
  "J'accepte la publication de ce résumé dans le livre des résumés du congrès.": "I agree to the publication of this abstract in the congress abstract book.",
  "La décision finale revient au comité scientifique.": "The final decision rests with the scientific committee.",
  "Récapitulatif": "Summary", "Longueur": "Length", "Envoyer le résumé": "Submit the abstract", "Effacer le formulaire": "Clear the form", "Envoi…": "Sending…",
  "Votre résumé a bien été enregistré": "Your abstract has been received", "Référence de soumission": "Submission reference", "Soumettre un autre résumé": "Submit another abstract", "Suivre ma soumission": "Track my submission",
  "Conservez votre numéro de référence. Il vous sera demandé pour suivre l'évaluation et pour toute correspondance avec le comité.": "Keep your reference number. You will need it to track the review and for any correspondence with the committee.",
  "Suivi de votre soumission": "Track your submission", "Suivi d'une décision": "Decision tracking", "Suivre l'évaluation": "Track the review", "Consulter": "Check",
  "Saisissez la référence reçue lors de l'envoi (ex. ICC27-0012) et l'adresse e-mail de l'auteur correspondant.": "Enter the reference you received on submission (e.g. ICC27-0012) and the corresponding author's e-mail address.",
  "Contacter le comité scientifique": "Contact the scientific committee", "Nous écrire": "Write to us", "Nom et prénom": "Full name", "Objet": "Subject", "Message": "Message", "Envoyer le message": "Send the message",
  "Une question sur la soumission, le programme ou l'inscription ? Le comité vous répond par e-mail.": "A question about submission, the programme or registration? The committee will reply by e-mail.",
  "En évaluation": "Under review", "Révision demandée": "Revision requested", "Accepté – Communication orale": "Accepted – Oral presentation", "Accepté – Poster": "Accepted – Poster", "Refusé": "Not accepted",
  "Votre résumé est en cours d'évaluation par le comité scientifique.": "Your abstract is being reviewed by the scientific committee.",
  "Le comité scientifique demande une révision de votre résumé. Consultez votre messagerie.": "The scientific committee requests a revision of your abstract. Please check your e-mail.",
  "Félicitations, votre travail est retenu pour une communication orale.": "Congratulations, your work has been accepted for an oral presentation.",
  "Félicitations, votre travail est retenu sous forme de poster.": "Congratulations, your work has been accepted as a poster.",
  "Votre résumé n'a pas été retenu pour cette édition.": "Your abstract was not accepted for this edition.",
  "Le formulaire est verrouillé. Suivi et contact restent accessibles.": "The form is locked. Tracking and contact remain available.", "Les soumissions sont closes.": "Submissions are closed.",
  "« Building the Future of Cosmetology — Science • Innovation • Excellence »": "“Building the Future of Cosmetology — Science • Innovation • Excellence”",
  /* thématiques par défaut */
  "Réglementation et sécurité des produits cosmétiques": "Cosmetic product regulation and safety", "Formulation, ingrédients et innovation cosmétique": "Formulation, ingredients and cosmetic innovation",
  "Dermocosmétique et dermopharmacie": "Dermocosmetics and dermopharmacy", "Médecine et procédures esthétiques": "Aesthetic medicine and procedures", "Cosmétovigilance et toxicologie": "Cosmetovigilance and toxicology",
  "Qualité, BPF (ISO 22716) et contrôle": "Quality, GMP (ISO 22716) and control", "Actifs naturels, biotechnologies et durabilité": "Natural actives, biotechnology and sustainability", "Marché, économie et communication en cosmétique": "Cosmetics market, economics and communication",

  "Alger": "Algiers", "Mme": "Ms", "M.": "Mr",
  "La Société Algérienne de Cosmétologie prend en charge 10 participants (transport, hébergement et restauration pendant le congrès). Les bourses sont attribuées par le comité d'organisation selon une grille d'évaluation : originalité du travail, répartition géographique, âge, fonction et avis du comité scientifique.": "The Algerian Society of Cosmetology covers 10 participants (travel, accommodation and meals during the congress). Grants are awarded by the organising committee using an evaluation grid: originality of the work, geographical spread, age, position and the scientific committee's opinion.",
  "2e Congrès International de Cosmétologie (ICC 2027)": "2nd International Congress of Cosmetology (ICC 2027)",
  /* ---- Messages (validation, serveur) ---- */
  "Cette question est obligatoire.": "This question is required.", "Champ obligatoire.": "Required field.", "Adresse e-mail invalide.": "Invalid e-mail address.", "Adresse e-mail non valide.": "Invalid e-mail address.",
  "Numéro de téléphone non valide.": "Invalid phone number.", "Numéro de téléphone obligatoire.": "Phone number required.", "Prénom et nom obligatoires.": "First and last name required.", "Établissement obligatoire.": "Institution required.",
  "Indiquez au moins une thématique.": "Choose at least one topic.", "Indiquez entre 3 et 5 mots-clés séparés par des virgules.": "Enter 3 to 5 keywords separated by commas.",
  "Indiquez si ce numéro est joignable sur WhatsApp.": "Say whether this number is on WhatsApp.", "Indiquez si votre numéro est joignable sur WhatsApp.": "Say whether your number is on WhatsApp.",
  "Indiquez si votre numéro de téléphone est sur WhatsApp.": "Say whether your phone number is on WhatsApp.", "Précisez la nature du conflit d'intérêts.": "Please specify the conflict of interest.",
  "Veuillez cocher tous les engagements pour envoyer votre résumé.": "Please tick all commitments to submit your abstract.", "Merci de préciser l'effectif de l'étude dans les résultats.": "Please state the study sample size in the results.",
  "La lettre de motivation est obligatoire pour candidater à la bourse.": "A motivation letter is required to apply for the grant.", "Âge non valide pour la candidature à la bourse.": "Invalid age for the grant application.",
  "Aucune soumission ne correspond à cette référence et cette adresse e-mail.": "No submission matches this reference and e-mail address.", "Objet et message obligatoires.": "Subject and message are required.",
  "Renseignez l'objet et le message.": "Please fill in the subject and message.", "Trop de tentatives. Patientez quelques minutes avant de réessayer.": "Too many attempts. Please wait a few minutes and try again.",
  "Connexion au serveur impossible. Vérifiez votre connexion Internet et réessayez.": "Cannot reach the server. Check your Internet connection and try again.", "L'envoi a échoué. Vérifiez votre connexion et réessayez.": "Sending failed. Check your connection and try again.",
  "Erreur serveur.": "Server error.", "Choisissez votre catégorie professionnelle.": "Choose your professional category.", "Choisissez votre formule : sans déjeuner ou avec déjeuner (J1 + J2).": "Choose your package: without lunch or with lunch (Day 1 + Day 2).",
  "Cochez votre catégorie d'inscription (étudiant, membre, communicant poster, communicant oral ou non membre).": "Tick your registration category (student, member, poster presenter, oral presenter or non-member).",
  "Communicant : indiquez la référence de votre résumé accepté et chargez votre dossier.": "Presenter: enter the reference of your accepted abstract and load your file.",
  "Cette adresse e-mail est déjà utilisée par une autre inscription.": "This e-mail address is already used by another registration.", "Indiquez la référence de votre résumé et votre adresse e-mail.": "Enter your abstract reference and your e-mail address.",
  "Badge introuvable.": "Badge not found.", "Lien de badge invalide.": "Invalid badge link.", "Inscription introuvable.": "Registration not found.", "La note doit être comprise entre 0 et 20.": "The score must be between 0 and 20.",
  "Lien d'attestation invalide.": "Invalid certificate link.", "Lien invalide.": "Invalid link.", "Indiquez votre prénom et votre nom.": "Enter your first and last name.", "Indiquez votre numéro de téléphone.": "Enter your phone number.", "Merci de cocher la case d'accord.": "Please tick the consent box."
  };
  for (var k in D) I.dict[k] = D[k];

  var MO = { janvier: 'January', 'février': 'February', mars: 'March', avril: 'April', mai: 'May', juin: 'June', juillet: 'July', 'août': 'August', septembre: 'September', octobre: 'October', novembre: 'November', 'décembre': 'December' };
  var JO = { lundi: 'Monday', mardi: 'Tuesday', mercredi: 'Wednesday', jeudi: 'Thursday', vendredi: 'Friday', samedi: 'Saturday', dimanche: 'Sunday' };
  var dt = function (s) { return String(s).replace(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/gi, function (m) { return JO[m.toLowerCase()]; })
    .replace(/\b(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\b/gi, function (m) { return MO[m.toLowerCase()]; }).replace(/ à (\d{1,2})h(\d{2})/g, ' at $1:$2'); };
  var role = function (s) { return s.split(', ').map(function (r) { return D[r] || r; }).join(', '); };
  I.rx.push(
    [/^[\d\s–-]+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) \d{4}$/i, function (m) { return dt(m); }],
    [/^2e Congrès International de Cosmétologie — (.+), Alger\.$/, function (m, d) { return '2nd International Congress of Cosmetology — ' + dt(d) + ', Algiers.'; }],
    [/^(\d+) interventions? · (.+)$/, function (m, n, r) { return n + (n === '1' ? ' talk · ' : ' talks · ') + role(r); }],
    [/^(\d+) activités?$/, function (m, n) { return n + (n === '1' ? ' activity' : ' activities'); }],
    [/^(\d+) sessions?$/, function (m, n) { return n + (n === '1' ? ' session' : ' sessions'); }],
    [/^(\d+) posters?$/, '$1 posters'], [/^(\d+) salles en parallèle$/, '$1 parallel rooms'],
    [/^(Page|Section) (\d+) sur (\d+)$/, '$1 $2 of $3'], [/^(\d+) \/ (\d+) mots$/, '$1 / $2 words'], [/^(\d+) mots?$/, '$1 words'],
    [/^Jour (\d+)$/, 'Day $1'], [/^Jour (\d+) · (.+)$/, function (m, n, r) { return 'Day ' + n + ' · ' + dt(r); }],
    [/^Âge au (.+)$/, function (m, d) { return 'Age on ' + dt(d); }],
    [/^(.+) à (\d{1,2}h\d{2})\. Résumé structuré de (\d+) mots maximum, en français\. La décision sera communiquée par e-mail à l'auteur correspondant\.$/,
      function (m, d, h, n) { return dt(d + ' à ' + h) + '. Structured abstract of up to ' + n + ' words, in French. The decision will be e-mailed to the corresponding author.'; }],
    [/^Heures de (.+?) \((.+?)\)\. Programme provisoire, susceptible d'évoluer jusqu'à la veille du congrès\. Dernière mise à jour : (.+)\.$/,
      function (m, c, z, u) { return c + ' time (' + z + '). Provisional programme, subject to change until the day before the congress. Last updated: ' + dt(u) + '.'; }],
    [/^Heures de (.+?) \((.+?)\)\.$/, '$1 time ($2).'],
    [/^— il peut encore évoluer et deviendra définitif la veille du congrès, le (.+)\.$/, function (m, d) { return '— it may still change and will become final the day before the congress, on ' + dt(d) + '.'; }],
    [/^Évaluateur : (.+)$/, 'Evaluator: $1'],
    [/^(\d+) intervenants?, modérateurs et présentateurs de posters/, function (m) { return m; }],
    [/^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) \d{1,2} (janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)( \d{4})?$/i, function (m) { return dt(m); }]
  );
})(window.I18N);
