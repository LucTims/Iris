import { describe, it, expect } from "vitest";
import { applySurgicalPatch, extractIrisEditsFromText } from "@/lib/ai/surgicalPatch";
import { detectIntent } from "@/lib/ai/intent-detector";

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

  it("remplace un titre H1 sans imbriquer de balise <h1><h1>", () => {
    const res = applySurgicalPatch(sampleChapter, {
      operation: "replace_passage",
      targetQuote: "Chapitre 1 : Vendre sur WhatsApp",
      newHtml: "<h1>Chapitre 1 : Lèves-toi et fonce</h1>",
    });

    expect(res.applied).toBe(true);
    expect(res.updatedHtml).toContain("<h1>Chapitre 1 : Lèves-toi et fonce</h1>");
    expect(res.updatedHtml).not.toContain("<h1><h1>");
  });
});

describe("detectIntent (édition live titres & relances)", () => {
  it("détecte un renommage de titre de chapitre", () => {
    expect(detectIntent("Change le titre du chapitre 1 en Lèves-toi et fonce")).toBe("MODIFY_CHAPTER");
    expect(detectIntent("Renomme le titre du chapitre 2")).toBe("MODIFY_CHAPTER");
  });

  it("détecte une relance quand l'utilisateur signale que la modif n'a pas été faite", () => {
    const history = [
      { sender: "user", text: "Change le titre du chapitre 1 en Lèves-toi et fonce" },
      { sender: "ai", text: "Je peux le faire." },
    ];
    expect(detectIntent("non tu n'as pas modifié", history)).toBe("MODIFY_CHAPTER");
  });
});

describe("extractIrisEditsFromText & titres avec tiret cadratin / apostrophe courbe", () => {
  it("remplace un titre avec tiret cadratin (—) et apostrophe courbe (’)", () => {
    const html = `<h1>Chapitre 1 — Tu mérites mieux que ce qu’on t’a laissé croire</h1><p>Texte du chapitre.</p>`;
    const res = applySurgicalPatch(html, {
      operation: "replace_passage",
      targetQuote: "Chapitre 1 — Tu mérites mieux que ce qu'on t'a laissé croire",
      newHtml: "<h1>Chapitre 1 — Lèves Toi et Bouge</h1>",
    });
    expect(res.applied).toBe(true);
    expect(res.updatedHtml).toContain("<h1>Chapitre 1 — Lèves Toi et Bouge</h1>");
    expect(res.updatedHtml).not.toContain("<h1><h1>");
  });

  it("extrait proprement un bloc <iris-edit> du flux et nettoie le texte visible", () => {
    const stream = `<iris-edit>{"operation":"replace_passage","targetQuote":"Chapitre 1 — Ancien","newHtml":"<h1>Chapitre 1 — Lèves Toi et Bouge</h1>","summary":"Titre mis à jour"}</iris-edit>\nLe titre du Chapitre 1 a été modifié en direct.`;
    const parsed = extractIrisEditsFromText(stream);
    expect(parsed.edits.length).toBe(1);
    expect(parsed.edits[0].newHtml).toBe("<h1>Chapitre 1 — Lèves Toi et Bouge</h1>");
    expect(parsed.visibleText).toBe("Le titre du Chapitre 1 a été modifié en direct.");
    expect(parsed.hasPendingEditTag).toBe(false);
  });

  it("masque un bloc <iris-edit> en cours de streaming avant </iris-edit>", () => {
    const partial = `Un instant… <iris-edit>{"operation":"replace_passage","targetQuote":"Ch`;
    const parsed = extractIrisEditsFromText(partial);
    expect(parsed.edits.length).toBe(0);
    expect(parsed.hasPendingEditTag).toBe(true);
    expect(parsed.visibleText).toBe("Un instant…");
  });
});
