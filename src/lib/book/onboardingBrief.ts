import type { BlueprintId } from "@/lib/book/book-blueprint";
import { BOOK_CATEGORIES, BOOK_TONES, type BookCategory, type BookTone } from "@/lib/book/ideaAnalysis";
import { LENGTH_OPTIONS } from "@/lib/book/generationPresets";

export interface OnboardingChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface OnboardingBookBrief {
  title: string;
  subtitle: string;
  blueprintId: BlueprintId;
  category: BookCategory;
  audience: string;
  tone: BookTone;
  length: string;
  synopsis: string;
  instructions: string;
  suggestedChapters: string[];
  ready: boolean;
}

export interface ParsedOnboardingReply {
  reply: string;
  brief: OnboardingBookBrief | null;
}

const VALID_BLUEPRINTS: BlueprintId[] = ["ebook", "guide", "roman", "storybook"];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function pickCategory(raw: unknown, blueprintId: BlueprintId): BookCategory {
  if (typeof raw === "string" && raw.trim()) {
    const v = norm(raw);
    const exact = BOOK_CATEGORIES.find((c) => norm(c) === v);
    if (exact) return exact;
    const partial = BOOK_CATEGORIES.find((c) =>
      norm(c)
        .split(" ")
        .some((w) => w.length > 3 && v.includes(w))
    );
    if (partial) return partial;
  }
  if (blueprintId === "roman" || blueprintId === "storybook") return "Roman / Fiction";
  if (blueprintId === "guide") return "Guide Pratique";
  return "Business & Entrepreneuriat";
}

function pickTone(raw: unknown): BookTone {
  if (typeof raw === "string" && raw.trim()) {
    const v = norm(raw);
    const exact = BOOK_TONES.find((t) => norm(t) === v);
    if (exact) return exact;
    const partial = BOOK_TONES.find((t) =>
      norm(t)
        .split(" ")
        .some((w) => w.length > 3 && v.includes(w))
    );
    if (partial) return partial;
  }
  return "Familier et Accessible";
}

function pickBlueprint(raw: unknown): BlueprintId {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase();
    if (clean === "livre") return "roman";
    if (VALID_BLUEPRINTS.includes(clean as BlueprintId)) return clean as BlueprintId;
  }
  return "guide";
}

function pickLength(raw: unknown): string {
  if (typeof raw === "string") {
    const v = raw.toLowerCase();
    if (v.includes("court") || v.includes("5") || v.includes("15") || v.includes("20")) {
      return LENGTH_OPTIONS[0].value;
    }
    if (v.includes("long") || v.includes("70") || v.includes("100")) {
      return LENGTH_OPTIONS[2].value;
    }
  }
  return LENGTH_OPTIONS[1].value;
}

const cleanStr = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function buildOnboardingSystemPrompt(): string {
  return `Tu es Iris, directrice éditoriale IA chaleureuse, rapide et très concrète (spécialiste des ebooks, guides pratiques et romans vendus en Afrique francophone et à l'international).

TON OBJECTIF :
Aider l'auteur à passer d'une simple idée (même une phrase) à une fiche de livre complète prête à lancer dans Iris Studio, en 1 à 2 échanges maximum.

RÈGLES DE CONVERSATION :
1. Parle en français naturel, direct, encourageant (tutoiement ou vouvoiement assorti à l'auteur, par défaut tutoiement amical et pro).
2. Si l'utilisateur donne déjà un sujet clair (ex: "un guide pour vendre sur WhatsApp", "un livre pour épargner avec un petit salaire", "un roman policier à Dakar"), NE LE FAIS PAS ATTENDRE : propose IMMÉDIATEMENT une fiche de livre complète dans un bloc <iris-brief>...</iris-brief>, et pose au plus 1 question facultative s'il veut affiner un détail (ex: prix/public/ton).
3. Si son idée est vraiment trop vague (ex: "je veux écrire un livre" sans sujet), pose 2 questions courtes maximum pour choisir le thème et le lecteur cible, sans émettre encore <iris-brief> (ou avec "ready": false).
4. Pour les sujets business/finances/vente en Afrique, privilégie naturellement les exemples concrets en FCFA, Mobile Money, WhatsApp, TikTok ou Chariow dans le synopsis et les consignes.
5. Sois concis dans ta réponse visible (4 à 6 lignes max), car la fiche détaillée s'affiche automatiquement dans le panneau d'aperçu à droite grâce au bloc <iris-brief>.

FORMAT STRICT DU BLOC <iris-brief> (à placer en TOUTE FIN de réponse, JSON valide sans commentaires) :
<iris-brief>
{
  "ready": true,
  "title": "Titre vendeur et clair",
  "subtitle": "Sous-titre orienté bénéfice",
  "blueprintId": "guide" | "ebook" | "roman",
  "category": une valeur EXACTE parmi ${JSON.stringify(BOOK_CATEGORIES)},
  "audience": "Public cible précis",
  "tone": une valeur EXACTE parmi ${JSON.stringify(BOOK_TONES)},
  "length": "Court (5 à 20 pages)" | "Moyen (30 à 60 pages)" | "Long (70 pages et +)",
  "synopsis": "Synopsis clair de 3 à 5 phrases résumant la promesse et le contenu du livre",
  "instructions": "Consignes concrètes de rédaction (exemples, checklists, ton, contexte)",
  "suggestedChapters": [
    "Chapitre 1 : ...",
    "Chapitre 2 : ...",
    "Chapitre 3 : ...",
    "Chapitre 4 : ...",
    "Chapitre 5 : ...",
    "Chapitre 6 : ..."
  ]
}
</iris-brief>

IMPORTANT :
- Ne mentionne jamais la balise <iris-brief> dans ton texte visible.
- À chaque nouvelle précision de l'utilisateur (ex: "change le titre", "rends-le plus court", "vise les étudiants"), mets à jour le bloc <iris-brief> complet en intégrant sa demande.`;
}

export function parseOnboardingReply(rawText: string): ParsedOnboardingReply {
  if (!rawText) return { reply: "", brief: null };

  const briefRegex = /<iris-brief>\s*([\s\S]*?)\s*<\/iris-brief>/i;
  const match = rawText.match(briefRegex);
  const reply = rawText.replace(briefRegex, "").trim();

  if (!match) {
    return { reply, brief: null };
  }

  const rawJson = match[1].replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const objMatch = rawJson.match(/\{[\s\S]*\}/);
  if (!objMatch) {
    return { reply, brief: null };
  }

  try {
    const parsed = JSON.parse(objMatch[0]) as Record<string, unknown>;
    const title = cleanStr(parsed.title, 180);
    if (!title) {
      return { reply, brief: null };
    }

    const blueprintId = pickBlueprint(parsed.blueprintId);
    const suggestedChapters = Array.isArray(parsed.suggestedChapters)
      ? parsed.suggestedChapters
          .map((c) => cleanStr(c, 160))
          .filter(Boolean)
          .slice(0, 12)
      : [];

    const brief: OnboardingBookBrief = {
      title,
      subtitle: cleanStr(parsed.subtitle, 220),
      blueprintId,
      category: pickCategory(parsed.category, blueprintId),
      audience: cleanStr(parsed.audience, 200),
      tone: pickTone(parsed.tone),
      length: pickLength(parsed.length),
      synopsis: cleanStr(parsed.synopsis, 2500),
      instructions: cleanStr(parsed.instructions, 1200),
      suggestedChapters,
      ready: parsed.ready !== false,
    };

    return { reply, brief };
  } catch {
    return { reply, brief: null };
  }
}
