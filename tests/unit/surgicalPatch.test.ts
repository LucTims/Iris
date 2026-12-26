import { describe, it, expect } from "vitest";
import { applySurgicalPatch } from "@/lib/ai/surgicalPatch";

describe("applySurgicalPatch", () => {
  const sampleChapter = `<h1>Chapitre 1 : Vendre sur WhatsApp</h1>
<p>Beaucoup d'entrepreneurs utilisent WhatsApp uniquement pour discuter avec leurs amis.</p>
<p>Pourtant, un <strong>statut bien structuré</strong> peut générer vos premières ventes dès cette semaine.</p>`;

  it("remplace uniquement le passage ciblé sans toucher au reste du chapitre", () => {
    const res = applySurgicalPatch(sampleChapter, {
      operation: "replace_passage",
      targetQuote: "Beaucoup d'entrepreneurs utilisent WhatsApp uniquement pour discuter avec leurs amis.",
      newHtml: "<p>À Douala comme à Abidjan, 80 % des commerçants n'exploitent encore qu'une fraction de WhatsApp Business.</p>",
    });

    expect(res.applied).toBe(true);
    expect(res.updatedHtml).toContain("<h1>Chapitre 1 : Vendre sur WhatsApp</h1>");
    expect(res.updatedHtml).toContain("À Douala comme à Abidjan");
    expect(res.updatedHtml).toContain("statut bien structuré");
    expect(res.updatedHtml).not.toContain("<p><p>");
  });

  it("retrouve une citation même avec des balises <strong> inline", () => {
    const res = applySurgicalPatch(sampleChapter, {
      operation: "replace_passage",
      targetQuote: "un statut bien structuré peut générer",
      newHtml: "une <strong>séquence de 3 statuts</strong> peut déclencher",
    });

    expect(res.applied).toBe(true);
    expect(res.updatedHtml).toContain("séquence de 3 statuts");
  });

  it("insère un encadré juste après le paragraphe ciblé", () => {
    const res = applySurgicalPatch(sampleChapter, {
      operation: "insert_after",
      targetQuote: "discuter avec leurs amis.",
      newHtml: `<div class="callout callout-tip"><p><strong>Astuce :</strong> Publiez 3 statuts par jour.</p></div>`,
    });

    expect(res.applied).toBe(true);
    const idxFirst = res.updatedHtml.indexOf("discuter avec leurs amis.</p>");
    const idxCallout = res.updatedHtml.indexOf("callout-tip");
    const idxSecond = res.updatedHtml.indexOf("statut bien structuré");
    expect(idxCallout).toBeGreaterThan(idxFirst);
    expect(idxCallout).toBeLessThan(idxSecond);
  });

  it("ajoute une section proprement à la fin du chapitre", () => {
    const res = applySurgicalPatch(sampleChapter, {
      operation: "append_section",
      newHtml: "<h2>Exercice pratique</h2><p>Créez votre catalogue aujourd'hui.</p>",
    });

    expect(res.applied).toBe(true);
    expect(res.updatedHtml.endsWith("<h2>Exercice pratique</h2><p>Créez votre catalogue aujourd'hui.</p>")).toBe(true);
  });
});
