import type { BlueprintId } from "@/lib/book/book-blueprint";
import type { WorkType } from "@/lib/book/work-type";
import type { BookCategory, BookTone } from "@/lib/book/ideaAnalysis";

export interface BestsellerTemplate {
  slug: string;
  badge: string;
  viralTag?: boolean;
  shortLabel: string;
  title: string;
  subtitle: string;
  blueprintId: BlueprintId;
  workType: WorkType;
  category: BookCategory;
  tone: BookTone;
  audience: string;
  length: string;
  estimatedPriceFcfa: string;
  targetPages: string;
  iconName: "MessageSquare" | "Briefcase" | "Wallet" | "GraduationCap" | "BookOpen";
  accentFrom: string;
  accentTo: string;
  highlights: string[];
  sampleChapters: string[];
  synopsis: string;
  instructions: string;
}

export const BESTSELLER_TEMPLATES: BestsellerTemplate[] = [
  {
    slug: "whatsapp",
    badge: "Top TikTok",
    viralTag: true,
    shortLabel: "Guide WhatsApp & Vente",
    title: "Vendre tous les jours sur WhatsApp, TikTok & Facebook",
    subtitle: "La méthode simple pour transformer vos statuts et messages en ventes quotidiennes en FCFA",
    blueprintId: "guide",
    workType: "guide",
    category: "Business & Entrepreneuriat",
    tone: "Familier et Accessible",
    audience: "Commerçants, e-commerçants et débutants en Afrique francophone qui veulent vendre avec leur téléphone",
    length: "Court (5 à 20 pages)",
    estimatedPriceFcfa: "2 500 – 5 000 FCFA",
    targetPages: "15 à 25 pages",
    iconName: "MessageSquare",
    accentFrom: "from-emerald-500",
    accentTo: "to-teal-600",
    highlights: [
      "Scripts de closing prêts à copier-coller",
      "Calendrier de statuts WhatsApp sur 7 jours",
      "Exemples chiffrés en FCFA & Mobile Money",
    ],
    sampleChapters: [
      "Pourquoi WhatsApp est la meilleure boutique en Afrique",
      "Configurer un profil WhatsApp Business qui inspire confiance",
      "La méthode des 4 statuts par jour qui déclenchent des messages",
      "Transformer une vidéo TikTok ou Facebook en prospect WhatsApp",
      "Scripts exacts pour conclure la vente et encaisser par Mobile Money",
      "Plan d'action sur 7 jours pour faire vos 10 premières ventes",
    ],
    synopsis:
      "Un guide pratique et ultra-concret pour aider toute personne disposant d'un smartphone en Afrique francophone à attirer des prospects depuis TikTok et Facebook, structurer son compte WhatsApp Business, publier des statuts qui vendent sans forcer, répondre aux objections prix et encaisser régulièrement par Mobile Money.",
    instructions:
      "Tutoie le lecteur avec un ton direct, encourageant et terrain. Inclus à chaque chapitre des exemples chiffrés en FCFA, des scripts de messages WhatsApp prêts à copier-coller, une checklist récapitulative et un exercice pratique applicable le jour même.",
  },
  {
    slug: "services",
    badge: "Très demandé",
    viralTag: true,
    shortLabel: "Services en ligne",
    title: "Gagner sa vie avec les services en ligne depuis l'Afrique",
    subtitle: "Comment monétiser une compétence simple avec son téléphone ou son ordinateur et trouver ses premiers clients",
    blueprintId: "guide",
    workType: "guide",
    category: "Business & Entrepreneuriat",
    tone: "Sérieux et Didactique",
    audience: "Étudiants, jeunes diplômés et salariés en Afrique francophone cherchant un revenu en ligne fiable",
    length: "Moyen (30 à 60 pages)",
    estimatedPriceFcfa: "3 000 – 7 000 FCFA",
    targetPages: "30 à 45 pages",
    iconName: "Briefcase",
    accentFrom: "from-orange-500",
    accentTo: "to-rose-600",
    highlights: [
      "7 services rentables sans gros capital de départ",
      "Grille de prix en FCFA & euros",
      "Méthode de prospection & paiement sécurisé",
    ],
    sampleChapters: [
      "Les 7 services en ligne les plus demandés (même sans diplôme)",
      "Choisir une offre claire que les clients paient sans hésiter",
      "Créer un portfolio crédible en 48 heures gratuitement",
      "Fixer ses tarifs en FCFA et en euros sans se brader",
      "Où trouver ses 5 premiers clients (LinkedIn, WhatsApp, plateformes)",
      "Livrer un travail impeccable, fidéliser et encaisser depuis l'Afrique",
    ],
    synopsis:
      "Un manuel étape par étape pour lancer une activité de prestataire de services en ligne depuis l'Afrique francophone (community management, montage vidéo court, design Canva, assistance virtuelle, rédaction, création de mini-sites). Il explique comment choisir un service rentable, bâtir une offre irrésistible, prospecter efficacement et recevoir ses paiements sans blocage.",
    instructions:
      "Style clair, concret et orienté résultats. Ajoute des études de cas réalistes en Afrique francophone (Abidjan, Douala, Dakar, Cotonou), des modèles de messages de prospection, des grilles tarifaires en FCFA et une feuille de route sur 30 jours.",
  },
  {
    slug: "epargne",
    badge: "Best-Seller",
    viralTag: true,
    shortLabel: "Épargne & Petit salaire",
    title: "Épargner et faire travailler son argent même avec un petit salaire",
    subtitle: "Le système réaliste pour sortir des fins de mois difficiles, sécuriser son avenir et lancer ses premiers revenus",
    blueprintId: "guide",
    workType: "guide",
    category: "Développement Personnel",
    tone: "Inspirant et Motivationnel",
    audience: "Jeunes actifs, salariés et débrouillards gagnant entre 50 000 et 300 000 FCFA par mois",
    length: "Moyen (30 à 60 pages)",
    estimatedPriceFcfa: "2 000 – 5 000 FCFA",
    targetPages: "30 à 50 pages",
    iconName: "Wallet",
    accentFrom: "from-amber-500",
    accentTo: "to-orange-600",
    highlights: [
      "Budget adapté aux réalités africaines (famille, imprévus)",
      "Méthode des enveloppes & tontine intelligente",
      "Plan sur 90 jours pour bâtir son fonds d'urgence",
    ],
    sampleChapters: [
      "Pourquoi l'argent disparaît toujours avant le 15 du mois",
      "Cartographier ses revenus et stopper les fuites invisibles",
      "La règle de répartition adaptée aux petits revenus en FCFA",
      "Gérer la pression sociale et l'aide familiale sans se ruiner",
      "Utiliser l'épargne bloquée et la tontine de manière stratégique",
      "Passer de l'épargne à un premier projet générateur de revenus",
    ],
    synopsis:
      "Un guide bienveillant et pragmatique pour apprendre à maîtriser son budget quand on a un petit salaire ou des revenus irréguliers. Il démonte les croyances limitantes sur l'argent, propose un découpage concret en FCFA tenant compte des charges familiales, et trace un chemin réaliste pour constituer un fonds de sécurité puis investir petit à petit.",
    instructions:
      "Ton empathique, concret, sans culpabiliser. Illustre avec des exemples de budgets mensuels réels (75 000 FCFA, 150 000 FCFA, 250 000 FCFA), des tableaux simples, des encadrés « Erreur à éviter » et un défi épargne sur 30 jours.",
  },
  {
    slug: "expertise",
    badge: "Monétisation",
    shortLabel: "Monétiser son savoir",
    title: "Transformer son savoir-faire en ebook vendu en automatique",
    subtitle: "Du brouillon au lancement sur Chariow et TikTok : créez un actif numérique rentable en un week-end",
    blueprintId: "ebook",
    workType: "ebook",
    category: "Guide Pratique",
    tone: "Familier et Accessible",
    audience: "Créateurs de contenu, professionnels, coachs et passionnés voulant créer leur premier produit digital",
    length: "Court (5 à 20 pages)",
    estimatedPriceFcfa: "2 500 – 5 000 FCFA",
    targetPages: "15 à 25 pages",
    iconName: "GraduationCap",
    accentFrom: "from-indigo-500",
    accentTo: "to-violet-600",
    highlights: [
      "Trouver un sujet qui répond à une douleur urgente",
      "Structurer un ebook clair et agréable à lire",
      "Vendre en automatique avec Chariow & TikTok",
    ],
    sampleChapters: [
      "Trouver l'idée d'ebook que votre audience est prête à payer",
      "Construire un plan irrésistible en 30 minutes",
      "Rédiger vite et bien sans sacrifier la qualité",
      "Créer une couverture professionnelle qui donne envie d'acheter",
      "Mettre en vente sur Chariow et attirer ses premiers acheteurs sur TikTok",
    ],
    synopsis:
      "Un ebook court et percutant qui montre comment transformer une expérience personnelle ou professionnelle en guide numérique vendable. De la validation du sujet à la mise en ligne sur une boutique digitale et la promotion organique sur les réseaux sociaux.",
    instructions:
      "Phrases courtes, rythme dynamique, checklists actionnables et exemples concrets de prix et de lancements sur Chariow et TikTok.",
  },
  {
    slug: "roman",
    badge: "Fiction",
    shortLabel: "Roman / Récit",
    title: "Le Secret de la Rue des Manguiers",
    subtitle: "Un récit captivant mêlant ambition, secrets de famille et rebondissements",
    blueprintId: "roman",
    workType: "livre",
    category: "Roman / Fiction",
    tone: "Épique et Descriptif",
    audience: "Lecteurs amateurs de romans contemporains, drames familiaux et récits d'émancipation",
    length: "Moyen (30 à 60 pages)",
    estimatedPriceFcfa: "3 000 – 6 000 FCFA",
    targetPages: "40 à 60 pages",
    iconName: "BookOpen",
    accentFrom: "from-rose-500",
    accentTo: "to-pink-600",
    highlights: [
      "Narration immersive avec dialogues vivants",
      "Personnages profonds et tension dramatique",
      "Chapitres calibrés avec fins haletantes",
    ],
    sampleChapters: [
      "Un retour inattendu au quartier",
      "La lettre glissée sous le vieux cahier",
      "Les non-dits du repas de famille",
      "Un choix qui change tout",
      "La vérité au grand jour",
      "Un nouveau départ",
    ],
    synopsis:
      "Après cinq années d'absence, une jeune femme revient dans la maison familiale où elle découvre un secret caché depuis son enfance. Entre loyauté familiale, choix amoureux et quête de liberté, chaque chapitre révèle une nouvelle pièce du puzzle.",
    instructions:
      "Écris dans un style littéraire fluide, riche en sensations (odeurs, sons, lumières), avec des dialogues naturels et des fins de chapitres qui donnent envie de tourner la page.",
  },
];

export function getBestsellerTemplate(slug?: string | null): BestsellerTemplate | null {
  if (!slug) return null;
  const clean = slug.trim().toLowerCase();
  return BESTSELLER_TEMPLATES.find((t) => t.slug === clean) ?? null;
}
