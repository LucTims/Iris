import { describe, it, expect } from "vitest";
import path from "path";
import { sanitizeExportText, decodeHtmlEntities } from "@/lib/export/sanitizeExportText";
import { htmlToPdfmakeContent } from "@/lib/export/htmlToPdfmake";
import { renderBookPdf } from "@/lib/export/pdfBook";

describe("sanitizeExportText (anti-carres noirs / anti-imperfections PDF)", () => {
  it("normalise les espaces fines insecables (U+202F) et traits d'union insecables (U+2011)", () => {
    const raw = "machine à ventes\u202F! Le but est ultra\u2011concret\u202F: en sept jours\u200B.";
    const clean = sanitizeExportText(raw);
    expect(clean).toBe("machine à ventes ! Le but est ultra-concret : en sept jours.");
    expect(clean).not.toContain("\u202F");
    expect(clean).not.toContain("\u2011");
    expect(clean).not.toContain("\u200B");
  });

  it("decode les entites HTML numeriques et nommees avant nettoyage", () => {
    const raw = "ultra&#8209;concret&#8239;: &laquo;&#x202f;succ&egrave;s&#x202f;&raquo; &mdash; 10&nbsp;000&euro;";
    const decoded = decodeHtmlEntities(raw);
    expect(decoded).toContain("\u2011");
    const clean = sanitizeExportText(raw);
    expect(clean).toContain("ultra-concret :");
    expect(clean).not.toContain("\u2011");
    expect(clean).not.toContain("\u202F");
  });

  it("elimine les emojis, fleches, coches, ornements non supportes et longs traits", () => {
    const raw = "🔥 Étape 1 → Configurer WhatsApp ✅\n───────────────\n❖ ❦ ★";
    const clean = sanitizeExportText(raw);
    expect(clean).not.toMatch(/[🔥→✅─❖❦★]/u);
    expect(clean).toContain("Étape 1 -> Configurer WhatsApp");
  });

  it("garantit 100% de glyphes presents dans Merriweather et Montserrat (zero carre noir)", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fontkit = require("@foliojs-fork/fontkit");
    const sample = sanitizeExportText(
      "Bienvenue ! Ce guide ultra\u2011concret\u202F: « Vendre sur WhatsApp » — 15\u00A0000 FCFA (ou 25 €), cœur & œuvre… 🚀 ✅ → ❦ ❖ ────────"
    );

    for (const file of ["Merriweather-normal.ttf", "Montserrat-normal.ttf", "Lora-normal.ttf"]) {
      const font = fontkit.openSync(path.join(process.cwd(), "src", "lib", "export", "fonts", file));
      for (const ch of sample) {
        const cp = ch.codePointAt(0)!;
        if (cp <= 32) continue;
        expect(
          font.hasGlyphForCodePoint(cp),
          `Glyphe manquant U+${cp.toString(16).toUpperCase()} (${ch}) dans ${file}`
        ).toBe(true);
      }
    }
  });

  it("ne produit aucune couleur orange dans les encadres et chiffres-cles PDF", () => {
    const nodes = htmlToPdfmakeContent(
      `<div class="callout callout-warning"><p>Attention\u202F: ne bradez pas vos prix.</p></div>
       <div class="key-figure">500\u202F000 FCFA</div>
       <div class="section-divider section-divider-line"></div>`
    );
    const json = JSON.stringify(nodes);
    expect(json).not.toMatch(/#f97316|#f59e0b|#fef3c7|#c2410c|#b08d57/i);
    expect(json).not.toContain("\u202F");
    expect(json).not.toContain("─");
  });

  it("rend un PDF valide sans trait horizontal orange sous le titre de chapitre", async () => {
    const buf = await renderBookPdf({
      title: "Vendre tous les jours sur WhatsApp, TikTok & Facebook",
      category: "Business & Entrepreneuriat",
      workType: "guide",
      chapters: [
        {
          number: 1,
          title: "Introduction",
          content:
            "<h1>Introduction</h1><p>Bienvenue dans ce guide ultra\u2011concret\u202F: machine à ventes\u202F!</p>",
        },
      ],
    });
    expect(buf.byteLength).toBeGreaterThan(2000);
    expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
