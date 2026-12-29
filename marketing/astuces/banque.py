"""Banque d'idées TikTok Iris « astuces » (vidéos voix + carrousels), validée dans le doc « Banque d'idées TikTok Iris ».
Usage : python3 banque.py  → banque.json (lu par le hub Cloudflare : table D1 tiktok_idees, colonne format)."""
import json, pathlib

SITE = 'irisboom.online'
TAGS = '#ebook #afrique #livre #produitdigital #iris'


def video(n, titre, kw, accroche, sous, bandeau, hook, tips, fin_voix):
    return {'format': 'astuce', 'episode': n, 'titre': titre, 'contenu': {
        'titre': titre, 'mot_cle': kw, 'accroche': accroche, 'sous_accroche': sous, 'bandeau': bandeau,
        'astuces': [{'nom': nom, 'puces': puces} for nom, _, puces in tips],
        'fin': {'titre': "Ton ebook, Iris l'écrit avec toi", 'site': SITE, 'cta': f'Écris {kw} en commentaire 👇'},
        'voix_textes': [hook] + [v for _, v, _ in tips] + [fin_voix],
        'legende': f'{titre} 📚 Enregistre pour plus tard. Écris {kw} en commentaire 👇 {TAGS}'}}


def carrousel(n, titre, kw, sur, couv, surligne, bandeau, tips, question, phrase):
    return {'format': 'carrousel', 'episode': n, 'titre': titre, 'contenu': {
        'titre': titre, 'mot_cle': kw, 'bandeau': bandeau,
        'couverture': {'sur': sur, 'titre': couv, 'surligne': surligne, 'glisse': 'Glisse pour tout voir →'},
        'astuces': [{'nom': nom, 'detail': det, 'puces': [[p, ''] for p in puces]} for nom, det, puces in tips],
        'fin': {'titre': "Ton ebook, Iris l'écrit avec toi", 'site': SITE, 'cta': f'Écris {kw} en commentaire 👇',
                'question': question, 'phrase': phrase},
        'legende': f'{titre} 📚 Glisse pour tout voir 👉 Enregistre ce post. Écris {kw} en commentaire 👇 {TAGS}'}}


B = []
# ---------- Vidéos d'astuces (voix de Fatou) ----------
# Chaque puce : [texte, mot déclencheur] ; elle apparaît quand Fatou prononce ce mot (début du mot).
B.append(video(2, '3 ebooks pour viser 500 000 FCFA par mois', '500K', ['500 000 F', 'par mois ?'], 'Le calcul avec 3 ebooks 🧮',
  '3 ebooks pour viser 500 000 F',
  'Tu veux viser 500 000 francs CFA par mois avec tes ebooks ? Voici le calcul avec trois ebooks.', [
  ("L'ebook de ton métier", 'Un : l\'ebook de ton métier. Vendu 5 000 francs, il suffit de 40 ventes pour faire 200 000 francs.',
   [['💰 5 000 F l\'ebook', 'vendu'], ['🎯 40 ventes = 200 000 F', '40']]),
  ('Un recueil de recettes', 'Deux : un recueil de recettes. À 3 000 francs, 50 ventes rapportent 150 000 francs.',
   [['💰 3 000 F le recueil', '3'], ['🎯 50 ventes = 150 000 F', '50']]),
  ('Une mini-formation', 'Trois : une mini-formation, un PDF avec des vidéos. À 15 000 francs, 10 ventes font 150 000 francs.',
   [['📘 PDF + vidéos', 'pdf'], ['🎯 10 ventes = 150 000 F', '10']]),
  ], 'Total : 500 000 francs par mois. Un objectif, pas une garantie. Iris t\'aide à écrire tes ebooks : écris cinq cents K en commentaire !'))
B.append(video(3, '5 erreurs qui empêchent ton ebook de se vendre', 'EBOOK', ['Ton ebook', 'ne se vend pas ?'], '5 erreurs à éviter ❌',
  '5 erreurs qui bloquent tes ventes',
  "Ton ebook ne se vend pas ? C'est peut-être à cause d'une de ces cinq erreurs.", [
  ('Couverture bâclée', 'Un : une couverture bâclée. Tes lecteurs la jugent en une seconde : soigne-la, même sur Canva.',
   [['⏱️ Jugée en 1 seconde', 'seconde'], ['🎨 Soigne-la, même sur Canva', 'soigne-la']]),
  ('Titre flou', 'Deux : un titre flou. Ton titre doit dire clairement le résultat que le lecteur va obtenir.',
   [['🎯 Un résultat clair', 'clairement'], ['📖 Ce que le lecteur gagne', 'obtenir']]),
  ('Prix au hasard', 'Trois : un prix au hasard. Regarde ce que coûtent les ebooks de ton sujet, puis place-toi au bon niveau.',
   [['🔍 Compare les prix', 'regarde'], ['⚖️ Le bon niveau', 'niveau']]),
  ("Pas d'extrait gratuit", 'Quatre : aucun extrait gratuit. Offre un chapitre : le lecteur goûte, puis il achète.',
   [['🎁 Un chapitre offert', 'offre'], ['🛒 Puis il achète', 'achète']]),
  ('Lancer sans public', "Cinq : lancer sans public. Parle de ton livre avant sa sortie, pour que des gens l'attendent.",
   [['📣 Parles-en avant', 'parle'], ["⏳ Des gens qui l'attendent", "l'attendent"]]),
  ], "Et pour écrire un ebook qui se vend, Iris t'accompagne de l'idée au livre fini. Écris EBOOK en commentaire !"))
B.append(video(4, '5 idées de livres à écrire en 2027', 'LIVRE', ['Quel livre', 'écrire en 2027 ?'], '5 idées qui intéressent les lecteurs 💡',
  '5 idées de livres pour 2027',
  'Tu veux écrire un livre en 2027, mais tu ne sais pas sur quoi ? Voici cinq idées qui intéressent beaucoup de lecteurs.', [
  ("Un guide sur l'IA", "Un : un guide sur l'IA. Tout le monde veut apprendre à l'utiliser, simplement, dans la vie de tous les jours.",
   [['🤖 Pour les débutants', 'apprendre'], ['📱 La vie de tous les jours', 'tous']]),
  ('Recettes de cuisine', 'Deux : tes recettes de cuisine. Les plats de chez nous, expliqués pas à pas, avec les bonnes quantités.',
   [['🍲 Les plats de chez nous', 'plats'], ['📏 Pas à pas', 'expliqués']]),
  ('Élevage de poules', "Trois : l'élevage de poules. Beaucoup de gens se lancent et cherchent un guide simple et concret.",
   [['🐔 Un projet qui démarre vite', 'lancent'], ['📋 Un guide concret', 'guide']]),
  ('Bricolage pour enfants', 'Quatre : du bricolage pour enfants. Les parents cherchent des activités faciles à faire à la maison.',
   [['✂️ Des activités faciles', 'activités'], ['🏠 À faire à la maison', 'maison']]),
  ('Histoires pour enfants', 'Cinq : des histoires pour enfants. Des contes de chez nous, à lire le soir avant de dormir.',
   [["📚 Des contes d'ici", 'contes'], ['🌙 Pour le soir', 'soir']]),
  ], "Choisis ton idée : Iris t'aide à l'écrire, de la première page au livre fini. Écris LIVRE en commentaire !"))
B.append(video(5, '5 astuces pour vendre ton ebook sur WhatsApp', 'WHATSAPP', ['Vends ton ebook', 'sur WhatsApp'], '5 astuces simples 📲',
  '5 astuces pour vendre sur WhatsApp',
  'Tu as WhatsApp ? Alors tu as déjà une boutique. Voici cinq astuces pour y vendre ton ebook.', [
  ('Un statut par jour', 'Un : un statut par jour. Montre un extrait, une page, un avis : tes contacts le voient tous les jours.',
   [['📸 Un extrait, une page, un avis', 'extrait'], ['👀 Vu chaque jour', 'voient']]),
  ('Le catalogue', 'Deux : le catalogue WhatsApp Business. Ton ebook a sa fiche, avec son prix et son image.',
   [['🛍️ Une fiche produit', 'fiche'], ['💰 Prix et image', 'prix']]),
  ('Les avis', 'Trois : les avis de tes lecteurs. Partage leurs messages, avec leur accord : c\'est la meilleure publicité.',
   [['💬 Leurs messages', 'messages'], ['⭐ La meilleure pub', 'meilleure']]),
  ('Une offre limitée', 'Quatre : une offre limitée. Un petit prix pendant 48 heures pousse les hésitants à acheter.',
   [['⏳ 48 heures', '48'], ["🛒 Les hésitants passent à l'achat", 'hésitants']]),
  ('Mobile Money', 'Cinq : un lien de paiement Mobile Money. Le client paie en un clic, et reçoit son ebook tout de suite.',
   [['📱 Paiement en un clic', 'clic'], ['📩 Ebook reçu tout de suite', 'reçoit']]),
  ], "Et pour écrire l'ebook que tu vas vendre, Iris t'accompagne de l'idée au livre fini. Écris WHATSAPP en commentaire !"))
B.append(video(6, "3 façons d'écrire des titres accrocheurs", 'TITRE', ['Un titre', 'qui fait vendre'], '3 formules à copier ✍️',
  '3 formules de titres accrocheurs',
  'Ton titre fait vendre ton livre, ou le fait oublier. Voici trois formules simples à copier.', [
  ('Comment… sans…', 'Un : la formule « comment… sans ». Par exemple : comment lancer ton élevage sans te ruiner.',
   [['💡 Comment lancer ton élevage…', 'exemple'], ['🚫 … sans te ruiner', 'ruiner']]),
  ('Un chiffre + un résultat', 'Deux : un chiffre et un résultat. Par exemple : sept méthodes pour vendre ton premier ebook.',
   [['🔢 7 méthodes…', 'sept'], ['🏆 … pour vendre ton premier ebook', 'vendre']]),
  ('Le guide pour débutants', 'Trois : le guide pour débutants. Par exemple : le guide de la couture pour débutants.',
   [['🧵 Le guide de la couture pour débutants', 'couture']]),
  ], "Ton titre est prêt ? Iris t'aide à écrire tout le livre, de l'idée jusqu'au livre fini. Écris TITRE en commentaire !"))
B.append(video(7, "Voici comment écrire avec l'IA sans que ça se voie : 4 règles simples", 'IA', ["Écrire avec l'IA", 'sans que ça se voie'],
  '4 règles simples 🤫', "4 règles pour écrire avec l'IA",
  "Voici comment écrire avec l'IA sans que ça se voie. Quatre règles simples.", [
  ('Tes histoires', "Un : raconte tes propres histoires. Ce que tu as vécu, aucune IA ne peut l'inventer.",
   [['🧠 Ton vécu', 'vécu'], ['✨ Impossible à inventer', "l'inventer"]]),
  ('Tes expressions', 'Deux : garde tes expressions. Ta façon de parler rend ton livre unique.',
   [['🗣️ Ta façon de parler', 'façon'], ['💎 Un livre unique', 'unique']]),
  ('Relis à voix haute', 'Trois : relis à voix haute. Si une phrase sonne faux, réécris-la avec tes mots.',
   [['👂 Ça sonne faux ?', 'sonne'], ['✏️ Réécris avec tes mots', 'réécris-la']]),
  ("Des exemples d'ici", "Quatre : ajoute des exemples d'ici. Des prix en francs CFA, des lieux et des prénoms que tes lecteurs connaissent.",
   [['💰 Des prix en FCFA', 'prix'], ["📍 Des lieux et des prénoms d'ici", 'lieux']]),
  ], "C'est comme ça qu'Iris travaille : elle écrit avec toi, avec ta voix et tes histoires. Écris IA en commentaire !"))
B.append(video(8, '3 façons de faire connaître ton ebook gratuitement sur TikTok', 'TIKTOK', ['Fais connaître', 'ton ebook'],
  'Gratuitement, sur TikTok 🚀', '3 façons de promouvoir ton ebook',
  'Pas de budget pour la publicité ? Voici trois façons de faire connaître ton ebook gratuitement sur TikTok.', [
  ('Un extrait par jour', 'Un : un extrait par jour. Une astuce tirée de ton livre, en trente secondes.',
   [['📖 Une astuce du livre', 'astuce'], ['⏱️ 30 secondes', 'trente']]),
  ('Les résultats', 'Deux : montre les résultats de tes lecteurs. Leur réussite donne envie aux autres.',
   [['🏆 Leur réussite', 'réussite'], ['🔥 Ça donne envie', 'envie']]),
  ('Réponds en vidéo', 'Trois : réponds aux questions en vidéo. Chaque commentaire devient une nouvelle vidéo.',
   [['💬 Un commentaire…', 'commentaire'], ['🎬 … une nouvelle vidéo', 'nouvelle']]),
  ], "Et pour écrire l'ebook à faire connaître, Iris t'accompagne de l'idée au livre fini. Écris TIKTOK en commentaire !"))
B.append(video(9, 'De ton expérience au livre en 4 étapes avec Iris', 'IRIS', ['Ton expérience', 'devient un livre'],
  '4 étapes avec Iris 📘', 'De ton expérience au livre',
  "Tu sais faire quelque chose que d'autres veulent apprendre ? Voici comment en faire un livre en quatre étapes avec Iris.", [
  ('Tu racontes', 'Un : tu racontes ce que tu sais. Comme à un ami, avec tes mots.',
   [['🗣️ Comme à un ami', 'ami'], ['💬 Avec tes mots', 'mots']]),
  ('Iris organise', 'Deux : Iris organise tes idées en chapitres. Tu vois ton livre prendre forme.',
   [['🗂️ Des chapitres clairs', 'chapitres'], ['📘 Ton livre prend forme', 'forme']]),
  ('Tu relis', 'Trois : tu relis et tu complètes. Tu gardes la main sur chaque page.',
   [['✏️ Tu complètes', 'complètes'], ['✋ Tu gardes la main', 'gardes']]),
  ('Tu publies', 'Quatre : tu publies et tu vends. Ton savoir devient un revenu.',
   [['🚀 Publié et en vente', 'vends'], ['💰 Un revenu', 'revenu']]),
  ], 'Ton savoir mérite un livre. Commence aujourd\'hui avec Iris, et écris IRIS en commentaire !'))

# ---------- Carrousels (tu ajoutes un son TikTok tendance au moment de publier) ----------
B.append(carrousel(2, '5 outils pour écrire ton livre sans être écrivain', 'OUTILS', 'Pas écrivain ? Pas grave.',
  '5 outils pour écrire ton livre', '5 outils', '5 outils pour écrire ton livre', [
  ('Iris', "Tu racontes ce que tu sais, Iris t'aide à en faire un livre, chapitre par chapitre.", ['✍️ Écriture guidée', '📘 Livre complet']),
  ('Google Docs', 'Partage ton texte à un proche : il commente directement, sans rien installer.', ['💬 Commentaires', '🆓 Gratuit']),
  ('Canva', 'Des modèles de couverture prêts à adapter, même sans être graphiste.', ['🎨 Modèles de couverture', '🆓 Version gratuite']),
  ('LanguageTool', "Il repère les fautes d'orthographe et de grammaire avant tes lecteurs.", ['✅ Orthographe', '🇫🇷 En français']),
  ('Chariow', 'Tu vends ton ebook et tes clients paient en Mobile Money.', ['📱 Mobile Money', '🌍 Afrique']),
  ], "Le plus dur, c'est de commencer.", "Iris t'aide à écrire ton livre, de l'idée jusqu'au livre fini."))
B.append(carrousel(3, 'Combien vendre ton ebook en FCFA ?', 'PRIX', 'Tu hésites sur le prix ?',
  'Combien vendre ton ebook en FCFA ?', 'en FCFA', 'Repères de prix en FCFA', [
  ('Guide court', 'Moins de 30 pages, un problème précis réglé vite.', ['💰 2 000 à 5 000 F']),
  ('Guide complet', 'Une méthode entière, avec des exemples et des étapes.', ['💰 5 000 à 15 000 F']),
  ('Ebook + bonus', 'Ajoute des modèles, des fiches ou des vidéos : la valeur monte.', ['💰 15 000 F et plus']),
  ("L'astuce", 'Commence avec un prix doux, puis monte après les premiers avis.', ['📈 Monte après les avis']),
  ], 'Ton prix est fixé ?', "Il ne manque plus que le livre : Iris l'écrit avec toi, de l'idée jusqu'au livre fini."))
B.append(carrousel(4, 'Écrire ton ebook en 30 jours : 7 étapes', 'PLAN', 'Ton ebook en un mois ?',
  'Écris ton ebook en 30 jours : 7 étapes', '30 jours', 'Ton ebook en 30 jours', [
  ('Choisis ton sujet', "Jours 1 et 2 : un sujet que tu connais et qu'on te demande souvent.", ['📅 Jours 1-2']),
  ('Définis ton lecteur', 'Jour 3 : pour qui tu écris ? Décris cette personne en une phrase.', ['📅 Jour 3']),
  ('Fais le plan', 'Jours 4 et 5 : 6 chapitres, du plus simple au plus avancé.', ['📅 Jours 4-5']),
  ('Écris', 'Jours 6 à 23 : un chapitre tous les 3 jours, sans viser la perfection.', ['📅 Jours 6-23']),
  ('Relis', 'Jours 24 à 27 : coupe ce qui est en trop et fais relire un proche.', ['📅 Jours 24-27']),
  ('Fais la couverture', 'Jour 28 : une couverture simple et lisible, même en petit.', ['📅 Jour 28']),
  ('Publie', 'Jours 29 et 30 : mets ton ebook en vente et annonce-le.', ['📅 Jours 29-30']),
  ], 'Tu veux aller plus vite ?', "Avec Iris, tu racontes et elle écrit avec toi, de l'idée jusqu'au livre fini."))
B.append(carrousel(5, "5 idées d'ebooks à lancer en 2027", 'IDEES', "En panne d'idée ?",
  "5 idées d'ebooks à lancer en 2027", '5 idées', "5 idées d'ebooks pour 2027", [
  ('Argent et tontine', 'Gérer son salaire, épargner, organiser une tontine : beaucoup cherchent ces conseils.', ['💰 Budget', '🤝 Tontine']),
  ('Élever des poulets', 'Un guide concret pour démarrer : poussins, alimentation, vente.', ['🐣 Démarrer', '📋 Étapes concrètes']),
  ('Recettes de chez nous', 'Les plats de la maison, expliqués pas à pas pour les jeunes et la diaspora.', ['🍲 Pas à pas', '✈️ Diaspora']),
  ('Réussir un concours', 'Méthodes, sujets corrigés, planning de révision : les candidats veulent réussir.', ['📚 Méthodes', '🗓️ Planning']),
  ('Lancer avec 50 000 F', "Des idées de petits commerces à lancer avec un petit capital, chiffres à l'appui.", ['💡 Idées', '🧮 Chiffres']),
  ], 'Une idée te parle ?', "Iris t'aide à en faire un livre, de l'idée jusqu'au livre fini."))
B.append(carrousel(6, "Ce qu'un ebook pro doit contenir", 'PRO', 'Ton ebook fait amateur ?',
  "Ce qu'un ebook pro doit contenir", 'ebook pro', "Ce qu'un ebook pro contient", [
  ('Un sommaire clair', "Le lecteur voit tout de suite ce qu'il va apprendre, et où le trouver.", ['🗂️ Facile à parcourir']),
  ('Une vraie promesse', "L'introduction dit quel résultat le lecteur aura à la fin du livre.", ['🎯 Un résultat annoncé']),
  ('Des chapitres courts', "Un chapitre, une idée : on avance vite et on n'abandonne pas.", ['⚡ Une idée par chapitre']),
  ('Des exercices', "Des checklists et des exercices pour passer à l'action tout de suite.", ['✅ Checklists', '✍️ Exercices']),
  ('Ton contact', 'La conclusion dit comment te joindre ou acheter ton prochain livre.', ['📲 WhatsApp, e-mail…']),
  ], 'Tu veux un ebook pro ?', "Iris construit le sommaire et les chapitres avec toi, de l'idée jusqu'au livre fini."))
B.append(carrousel(7, 'Ebook, formation ou coaching : par quoi commencer ?', 'EBOOK', 'Tu veux vendre ton savoir ?',
  'Ebook, formation ou coaching : par quoi commencer ?', 'par quoi commencer ?', 'Par quoi commencer ?', [
  ("L'ebook", 'Simple à créer, petit prix, et il se vend même quand tu dors.', ['✅ Facile', '💤 Se vend sans toi']),
  ('La formation', 'Plus chère, mais plus longue à préparer : vidéos, modules, suivi.', ['💰 Prix plus haut', '⏳ Plus de travail']),
  ('Le coaching', 'Tu vends ton temps : ça rapporte vite, mais tes heures sont limitées.', ['🕐 Ton temps', '📉 Heures limitées']),
  ('Notre conseil', "Commence par l'ebook : il te fait connaître, puis propose la suite.", ["🥇 L'ebook d'abord"]),
  ], 'Prêt pour ton premier ebook ?', "Iris l'écrit avec toi, de l'idée jusqu'au livre fini."))
B.append(carrousel(8, "5 questions à te poser avant d'écrire ton ebook", 'QUESTIONS', 'Avant la première page',
  "5 questions à te poser avant d'écrire ton ebook", '5 questions', "5 questions avant d'écrire", [
  ('Pour qui ?', "Décris ton lecteur : son âge, son métier, ce qu'il veut.", ['👤 Ton lecteur']),
  ('Quel problème ?', 'Ton livre doit régler un problème précis, pas tout expliquer.', ['🎯 Un problème précis']),
  ('Pourquoi toi ?', "Ton expérience, tes résultats : c'est ce qui donne confiance.", ['🏅 Ton expérience']),
  ('Combien ?', 'Combien ton lecteur paierait-il pour régler ce problème ?', ['💰 Le bon prix']),
  ('Où le trouver ?', 'WhatsApp, TikTok, Facebook : où sont tes futurs lecteurs ?', ['📍 Tes canaux']),
  ], 'Tu as tes réponses ?', 'Iris transforme tes réponses en plan, puis en livre fini.'))
B.append(carrousel(9, 'Checklist avant de publier ton ebook', 'CHECK', 'Ton ebook est fini ?',
  'La checklist avant de le publier', 'checklist', 'Checklist avant de publier', [
  ('Relu par 2 personnes', 'Deux regards neufs repèrent ce que tu ne vois plus.', ['👀 2 relecteurs']),
  ('Couverture lisible', "Vérifie qu'on lit le titre même en tout petit, comme sur un téléphone.", ['📱 Test en miniature']),
  ('Titre testé', 'Montre-le à 5 personnes : comprennent-elles tout de suite le sujet ?', ['🧪 5 avis']),
  ('Prix fixé', 'Un prix clair, en FCFA, adapté à ton lecteur.', ['💰 En FCFA']),
  ('Page de vente prête', 'Une image, trois avantages, le prix et le lien de paiement.', ['🛒 Prête à vendre']),
  ("3 posts d'annonce", 'Prépare trois publications pour annoncer la sortie.', ['📣 Annonce prête']),
  ], 'Tout est coché ?', "Et s'il te manque encore le livre, Iris l'écrit avec toi, de l'idée jusqu'au livre fini."))

# Vérification : chaque mot déclencheur est bien prononcé dans la phrase de son astuce.
import re
for it in B:
    c = it['contenu']
    if it['format'] != 'astuce':
        continue
    assert len(c['voix_textes']) == len(c['astuces']) + 2
    for a, v in zip(c['astuces'], c['voix_textes'][1:]):
        mots = [m.lower() for m in re.findall(r"\S+", v)]
        for _, d in a['puces']:
            assert any(m.startswith(d.lower()) for m in mots), (it['titre'], d)
pathlib.Path(__file__).with_name('banque.json').write_text(json.dumps(B, ensure_ascii=False, indent=1))
print(len(B), 'idées :', sum(i['format'] == 'astuce' for i in B), 'vidéos,', sum(i['format'] == 'carrousel' for i in B), 'carrousels')
