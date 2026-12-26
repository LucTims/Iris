/**
 * Nettoyage typographique pour l'export (PDF, DOCX, EPUB).
 *
 * Les modèles d'IA génèrent fréquemment des caractères Unicode typographiques
 * ou décoratifs (espace fine insécable U+202F avant « ! : ? ; », trait
 * d'union insécable U+2011 dans « ultra‑concret », emojis, flèches →, coches ✓,
 * ornements ❦ / ❖, filets ─) absents des polices TTF embarquées (Merriweather,
 * Montserrat, Lora, Source Serif, etc.).
 *
 * Dans pdfmake / PDFKit, un glyphe absent affiche un carré noir barré (☒) ET
 * fausse l'avance horizontale du curseur (chevauchement de mots). Ce module
 * normalise systématiquement tout texte avant rendu.
 */

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  euro: "€",
  oelig: "œ",
  OElig: "Œ",
  copy: "©",
  reg: "®",
  trade: "™",
  times: "×",
  deg: "°",
  bull: "•",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  euml: "ë",
  agrave: "à",
  acirc: "â",
  auml: "ä",
  ccedil: "ç",
  icirc: "î",
  iuml: "ï",
  ocirc: "ô",
  ouml: "ö",
  ugrave: "ù",
  ucirc: "û",
  uuml: "ü",
  Eacute: "É",
  Egrave: "È",
  Ecirc: "Ê",
  Agrave: "À",
  Ccedil: "Ç",
};

/** Décode les entités HTML nommées et numériques (décimales et hexadécimales). */
export function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => (name in NAMED_ENTITIES ? NAMED_ENTITIES[name] : full));
}

/**
 * Normalise un texte pour garantir 0 glyphe manquant (☒) et 0 chevauchement
 * dans les exports PDF (toutes les polices TTF embarquées) et DOCX.
 */
export function sanitizeExportText(input: string): string {
  if (!input) return "";

  let s = decodeHtmlEntities(input);

  // 1. Espaces Unicode exotiques (dont U+202F espace fine insécable) -> espace simple
  s = s.replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ");

  // 2. Traits d'union / tirets exotiques (dont U+2011 non-breaking hyphen) -> tiret standard
  s = s.replace(/[\u2010\u2011\u2012\u2212\uFE58\uFE63\uFF0D]/g, "-");
  // Barre horizontale U+2015 -> tiret cadratin U+2014 (présent dans toutes nos polices)
  s = s.replace(/\u2015/g, "—");

  // 3. Caractères invisibles, zero-width, soft-hyphen, sélecteurs de variation emoji
  s = s.replace(/[\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFE0E\uFE0F\uFEFF]/g, "");

  // 4. Filets / lignes de dessin Unicode (───, ━━━, ═══) retirés
  s = s.replace(/[\u2500-\u257F]{2,}/g, "");
  s = s.replace(/[\u2500-\u257F]/g, "-");

  // 5. Symboles fréquents générés par l'IA absents des polices de livre
  s = s
    .replace(/[→➔➜➤⇒⟹▸►▶]/g, "->")
    .replace(/[←⇐⟸◂◄◀]/g, "<-")
    .replace(/[↔⇔]/g, "<->")
    .replace(/[✅✓✔☑]/g, "•")
    .replace(/[❌✗✘☒]/g, "-")
    .replace(/[☐▪▫●○◆◇❖❦★☆✦✧•‣⁃]/g, "•");

  // 6. Emojis / pictogrammes / paires de substitution hors plan BMP (toujours absents des TTF)
  s = s.replace(/\p{Extended_Pictographic}/gu, "");
  s = s.replace(/[\uD800-\uDFFF]/g, "");

  // 7. Filet de sécurité final : tout symbole technique/dingbat/flèche restant
  //    hors ASCII + Latin-1 + Latin Extended + ponctuation typographique sûre
  //    est retiré pour empêcher tout carré noir barré (☒).
  s = s.replace(
    /[^\t\n\r\u0020-\u007E\u00A1-\u00FF\u0100-\u024F\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\u2122]/g,
    ""
  );

  // 8. Évite les doubles espaces créés après suppression d'un emoji/symbole
  //    (tout en préservant les retours à la ligne intentionnels).
  s = s.replace(/ {2,}/g, " ");

  return s;
}
