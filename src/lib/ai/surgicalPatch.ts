/**
 * Moteur de patch chirurgical HTML pour l'éditeur interactif Iris Studio (style Claude).
 *
 * Au lieu de régénérer tout un chapitre de 3 000 mots pour corriger un paragraphe
 * ou insérer un exemple, l'IA renvoie une opération ciblée (`replace_passage`,
 * `insert_after`, `append_section`) : 5× à 10× moins cher en pièces, 5× plus
 * rapide, et directement visualisable en diff (avant/après) dans l'éditeur.
 */

export type SurgicalOperation =
  | "replace_passage"
  | "insert_after"
  | "append_section"
  | "full_rewrite";

export interface SurgicalPatchInput {
  operation: SurgicalOperation;
  /** Extrait exact (ou quasi-exact) présent dans le chapitre à remplacer ou après lequel insérer. */
  targetQuote?: string;
  /** Nouveau bloc HTML (propre, sans balises <html>/<body> ni clôtures ```html). */
  newHtml: string;
}

export interface SurgicalPatchResult {
  applied: boolean;
  operation: SurgicalOperation;
  updatedHtml: string;
  beforeHtml: string;
  afterHtml: string;
}

/** Nettoie les blocs Markdown résiduels autour d'un fragment HTML renvoyé par un LLM. */
export function cleanHtmlFragment(raw: string): string {
  return (raw || "")
    .replace(/^```html\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Construit une regex tolérante aux espaces multiples et aux balises HTML inline
 * intermédiaires (<strong>, <em>, <span>…) afin de retrouver une citation texte
 * à l'intérieur du HTML d'un chapitre.
 */
function findQuoteRangeInHtml(
  html: string,
  quote: string
): { start: number; end: number; matched: string } | null {
  const cleanQuote = quote.replace(/\s+/g, " ").trim();
  if (!cleanQuote) return null;

  // 1) Correspondance exacte directe
  const exactIdx = html.indexOf(cleanQuote);
  if (exactIdx !== -1) {
    return { start: exactIdx, end: exactIdx + cleanQuote.length, matched: cleanQuote };
  }

  // 2) Correspondance tolérante aux balises inline, ponctuation (: – -) et espaces
  const tokens = cleanQuote.split(" ").filter(Boolean);
  if (tokens.length === 0) return null;
  const pattern = tokens
    .map((t) => (/^[:\-–—]$/.test(t) ? "[:\\-–—]" : escapeRegExp(t)))
    .join("(?:\\s|&nbsp;|<\\/?(?:strong|em|b|i|u|span|mark|a)[^>]*>)+");

  try {
    const re = new RegExp(pattern, "i");
    const m = re.exec(html);
    if (m && m.index !== undefined) {
      return { start: m.index, end: m.index + m[0].length, matched: m[0] };
    }
  } catch {
    // Regex trop longue ou invalide
  }

  // 3) Si la citation est longue, tenter sur les 8 premiers mots pour localiser le paragraphe
  if (tokens.length > 8) {
    const shortQuote = tokens.slice(0, 8).join(" ");
    const shortMatch = findQuoteRangeInHtml(html, shortQuote);
    if (shortMatch) {
      // Étendre jusqu'à la fin du bloc courant (</p>, </li>, </h2>, </div>)
      const tail = html.slice(shortMatch.end);
      const closeMatch = tail.match(/^[\s\S]*?(?=<\/(?:p|li|h[1-6]|blockquote|div)>)/i);
      if (closeMatch) {
        const end = shortMatch.end + closeMatch[0].length;
        return { start: shortMatch.start, end, matched: html.slice(shortMatch.start, end) };
      }
      return shortMatch;
    }
  }

  return null;
}

/** Trouve l'index juste après la balise fermante du bloc contenant `pos`. */
function findBlockEndAfter(html: string, pos: number): number {
  const tail = html.slice(pos);
  const m = tail.match(/^[\s\S]*?<\/(?:p|h[1-6]|ul|ol|blockquote|div|table|figure)>/i);
  if (m) return pos + m[0].length;
  return pos;
}

/**
 * Applique un patch chirurgical sur `chapterHtml`.
 * Ne détruit jamais le reste du chapitre : en cas de citation introuvable sur
 * `insert_after`, l'insertion se fait proprement en fin de chapitre.
 */
export function applySurgicalPatch(
  chapterHtml: string,
  patch: SurgicalPatchInput
): SurgicalPatchResult {
  const original = chapterHtml || "";
  const cleanedNew = cleanHtmlFragment(patch.newHtml);

  if (!cleanedNew) {
    return {
      applied: false,
      operation: patch.operation,
      updatedHtml: original,
      beforeHtml: "",
      afterHtml: "",
    };
  }

  if (patch.operation === "full_rewrite") {
    return {
      applied: true,
      operation: "full_rewrite",
      updatedHtml: cleanedNew,
      beforeHtml: original,
      afterHtml: cleanedNew,
    };
  }

  if (patch.operation === "append_section") {
    const separator = original.trim() ? "\n" : "";
    return {
      applied: true,
      operation: "append_section",
      updatedHtml: `${original}${separator}${cleanedNew}`,
      beforeHtml: "",
      afterHtml: cleanedNew,
    };
  }

  if (patch.operation === "insert_after") {
    const range = patch.targetQuote ? findQuoteRangeInHtml(original, patch.targetQuote) : null;
    if (range) {
      const insertPos = findBlockEndAfter(original, range.end);
      const updated = `${original.slice(0, insertPos)}\n${cleanedNew}${original.slice(insertPos)}`;
      return {
        applied: true,
        operation: "insert_after",
        updatedHtml: updated,
        beforeHtml: "",
        afterHtml: cleanedNew,
      };
    }
    // Repli propre : ajout en fin de chapitre si l'ancre n'a pas été retrouvée
    const separator = original.trim() ? "\n" : "";
    return {
      applied: true,
      operation: "append_section",
      updatedHtml: `${original}${separator}${cleanedNew}`,
      beforeHtml: "",
      afterHtml: cleanedNew,
    };
  }

  // operation === "replace_passage"
  const range = patch.targetQuote ? findQuoteRangeInHtml(original, patch.targetQuote) : null;
  if (!range) {
    return {
      applied: false,
      operation: "replace_passage",
      updatedHtml: original,
      beforeHtml: patch.targetQuote || "",
      afterHtml: cleanedNew,
    };
  }

  // Si le remplacement est un bloc (<p>…</p> ou <h1-6>…</h1-6>) et que la citation
  // couvre l'intérieur complet de ce bloc, on remplace toute la balise pour éviter
  // un <p><p> ou <h1><h1> imbriqué.
  let start = range.start;
  let end = range.end;
  const isBlockReplacement = /^<(?:p|h[1-6]|div|ul|ol|blockquote|table|figure)\b/i.test(cleanedNew);
  if (isBlockReplacement) {
    const beforeSlice = original.slice(Math.max(0, start - 60), start);
    const openTag = beforeSlice.match(/<(p|h[1-6])[^>]*>\s*$/i);
    if (openTag) {
      const tag = openTag[1];
      const afterSlice = original.slice(end, end + 20);
      const closeTag = afterSlice.match(new RegExp(`^\\s*<\\/${tag}>`, "i"));
      if (closeTag) {
        start -= openTag[0].length;
        end += closeTag[0].length;
      }
    }
  }

  const beforeHtml = original.slice(start, end);
  const updatedHtml = `${original.slice(0, start)}${cleanedNew}${original.slice(end)}`;

  return {
    applied: true,
    operation: "replace_passage",
    updatedHtml,
    beforeHtml,
    afterHtml: cleanedNew,
  };
}
