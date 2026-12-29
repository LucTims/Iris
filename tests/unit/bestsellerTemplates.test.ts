import { describe, it, expect } from "vitest";
import { BESTSELLER_TEMPLATES, getBestsellerTemplate } from "@/lib/book/bestsellerTemplates";
import { BOOK_CATEGORIES, BOOK_TONES } from "@/lib/book/ideaAnalysis";
import { parseOnboardingReply } from "@/lib/book/onboardingBrief";

describe("BESTSELLER_TEMPLATES", () => {
  it("contient les 3 guides phares alignes sur la video TikTok virale", () => {
    const slugs = BESTSELLER_TEMPLATES.map((t) => t.slug);
    expect(slugs).toContain("whatsapp");
    expect(slugs).toContain("services");
    expect(slugs).toContain("epargne");
    expect(BESTSELLER_TEMPLATES.length).toBeGreaterThanOrEqual(5);
  });

  it("utilise uniquement des categories, tons et champs valides", () => {
    for (const tpl of BESTSELLER_TEMPLATES) {
      expect(BOOK_CATEGORIES).toContain(tpl.category);
      expect(BOOK_TONES).toContain(tpl.tone);
      expect(tpl.title.length).toBeGreaterThan(8);
      expect(tpl.synopsis.length).toBeGreaterThan(40);
      expect(tpl.sampleChapters.length).toBeGreaterThanOrEqual(5);
      expect(tpl.highlights.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("retrouve un modele par slug insensible a la casse", () => {
    const tpl = getBestsellerTemplate("  WHATSAPP ");
    expect(tpl?.slug).toBe("whatsapp");
    expect(getBestsellerTemplate("inexistant")).toBeNull();
    expect(getBestsellerTemplate(null)).toBeNull();
  });
});

describe("parseOnboardingReply", () => {
  it("extrait proprement le texte visible et la fiche <iris-brief>", () => {
    const raw = `Excellente idée ! Voici une proposition prête à vendre sur Chariow.

<iris-brief>
{
  "ready": true,
  "title": "Vendre sur WhatsApp en 7 jours",
  "subtitle": "Scripts et statuts qui convertissent en FCFA",
  "blueprintId": "guide",
  "category": "Business & Entrepreneuriat",
  "audience": "Commerçants et débutants en Afrique",
  "tone": "Familier et Accessible",
  "length": "Court (5 à 20 pages)",
  "synopsis": "Un guide terrain pour encaisser ses premières ventes sur WhatsApp.",
  "instructions": "Tutoie le lecteur et ajoute des exemples en FCFA.",
  "suggestedChapters": [
    "Chapitre 1 : Configurer WhatsApp Business",
    "Chapitre 2 : Les 4 statuts qui vendent"
  ]
}
</iris-brief>`;

    const parsed = parseOnboardingReply(raw);
    expect(parsed.reply).toBe("Excellente idée ! Voici une proposition prête à vendre sur Chariow.");
    expect(parsed.brief).not.toBeNull();
    expect(parsed.brief?.title).toBe("Vendre sur WhatsApp en 7 jours");
    expect(parsed.brief?.blueprintId).toBe("guide");
    expect(parsed.brief?.category).toBe("Business & Entrepreneuriat");
    expect(parsed.brief?.suggestedChapters).toHaveLength(2);
    expect(parsed.brief?.ready).toBe(true);
  });

  it("normalise les valeurs approximatives renvoyees par un LLM", () => {
    const raw = `Parfait, on part sur un roman !
<iris-brief>
\`\`\`json
{
  "title": "Les Ombres de Douala",
  "blueprintId": "livre",
  "category": "fiction contemporaine",
  "tone": "épique",
  "length": "long 80 pages",
  "synopsis": "Un polar haletant."
}
\`\`\`
</iris-brief>`;

    const parsed = parseOnboardingReply(raw);
    expect(parsed.reply).toBe("Parfait, on part sur un roman !");
    expect(parsed.brief?.blueprintId).toBe("roman");
    expect(parsed.brief?.category).toBe("Roman / Fiction");
    expect(parsed.brief?.tone).toBe("Épique et Descriptif");
    expect(parsed.brief?.length).toBe("Long (70 pages et +)");
  });

  it("ne plante jamais quand aucun bloc ou un JSON invalide est renvoye", () => {
    const noBlock = parseOnboardingReply("Quel sujet aimerais-tu aborder ?");
    expect(noBlock.reply).toBe("Quel sujet aimerais-tu aborder ?");
    expect(noBlock.brief).toBeNull();

    const broken = parseOnboardingReply("Voici <iris-brief>{not valid json}</iris-brief>");
    expect(broken.reply).toBe("Voici");
    expect(broken.brief).toBeNull();
  });
});
