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
 * Construit une regex tolérante aux espaces multiples, apostrophes droites/courbes,
 * tirets/deux-points et balises HTML inline intermédiaires (<strong>, <em>, <span>…).
 */
function tokenToFlexiblePattern(token: string): string {
  if (/^[:\-–—]$/.test(token)) return "(?:[:\\-–—]|&mdash;|&ndash;)";
  let out = "";
  for (const ch of token) {
    if (ch === "'" || ch === "’" || ch === "‘") {
      out += "(?:['’‘]|&#39;|&rsquo;|&apos;)";
    } else if (ch === "-" || ch === "–" || ch === "—") {
      out += "(?:[\\-–—:]|&mdash;|&ndash;)";
    } else {
      out += escapeRegExp(ch);
    }
  }
  return out;
}

function findQuoteRangeInHtml(
  html: string,
  quote: string
): { start: number; end: number; matched: string } | null {
  const cleanQuote = quote
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleanQuote) return null;

  // 1) Correspondance exacte directe
  const exactIdx = html.indexOf(cleanQuote);
  if (exactIdx !== -1) {
    return { start: exactIdx, end: exactIdx + cleanQuote.length, matched: cleanQuote };
  }

  // 2) Correspondance tolérante aux balises inline, apostrophes courbes, tirets et espaces
  const tokens = cleanQuote.split(" ").filter(Boolean);
  if (tokens.length === 0) return null;
  const pattern = tokens
    .map(tokenToFlexiblePattern)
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

  // 3) Si la citation est longue, tenter sur les 8 premiers mots pour localiser le bloc
  if (tokens.length > 8) {
    const shortQuote = tokens.slice(0, 8).join(" ");
    const shortMatch = findQuoteRangeInHtml(html, shortQuote);
    if (shortMatch) {
      const tail = html.slice(shortMatch.end);
      const closeMatch = tail.match(/^[\s\S]*?(?=<\/(?:p|li|h[1-6]|blockquote|div)>)/i);
      if (closeMatch) {
        const end = shortMatch.end + closeMatch[0].length;
        return { start: shortMatch.start, end, matched: html.slice(shortMatch.start, end) };
      }
      return shortMatch;
    }
  }

  // 4) Repli spécial titres de chapitre ("Chapitre 1 ...", "Introduction", "Conclusion")
  const chapPrefix = cleanQuote.match(/^(chapitre\s+\d+|introduction|conclusion|prologue|[ée]pilogue)\b/i);
  if (chapPrefix) {
    const prefixRe = new RegExp(
      `<h[1-3][^>]*>\\s*${escapeRegExp(chapPrefix[1]).replace(/\s+/g, "\\s+")}[\\s\\S]*?<\\/h[1-3]>`,
      "i"
    );
    const hm = prefixRe.exec(html);
    if (hm && hm.index !== undefined) {
      return { start: hm.index, end: hm.index + hm[0].length, matched: hm[0] };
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

export interface StreamIrisEditCommand {
  operation: SurgicalOperation;
  chapterIndex?: number;
  targetQuote?: string;
  newHtml: string;
  newChapterTitle?: string;
  summary?: string;
}

/**
 * Extrait les blocs `<iris-edit>{...}</iris-edit>` émis par Iris dans un flux
 * de chat en direct (façon Artifacts Claude) et renvoie le texte visible nettoyé
 * (sans jamais afficher de balise technique ou de bloc incomplet en cours de stream).
 */
export function extractIrisEditsFromText(rawText: string): {
  visibleText: string;
  edits: StreamIrisEditCommand[];
  hasPendingEditTag: boolean;
} {
  const edits: StreamIrisEditCommand[] = [];
  let visible = rawText || "";

  // 1. Extraire tous les blocs complets <iris-edit>...</iris-edit>
  visible = visible.replace(/<iris-edit>\s*([\s\S]*?)\s*<\/iris-edit>/gi, (_match, inner) => {
    const candidate = String(inner || "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && typeof parsed.newHtml === "string" && parsed.newHtml.trim()) {
        const op: SurgicalOperation =
          parsed.operation === "insert_after" ||
          parsed.operation === "append_section" ||
          parsed.operation === "full_rewrite"
            ? parsed.operation
            : "replace_passage";
        edits.push({
          operation: op,
          ...(typeof parsed.chapterIndex === "number" ? { chapterIndex: parsed.chapterIndex } : {}),
          ...(typeof parsed.targetQuote === "string" ? { targetQuote: parsed.targetQuote } : {}),
          newHtml: parsed.newHtml,
          ...(typeof parsed.newChapterTitle === "string" ? { newChapterTitle: parsed.newChapterTitle } : {}),
          ...(typeof parsed.summary === "string" ? { summary: parsed.summary } : {}),
        });
      }
    } catch {
      // JSON invalide ignoré sans casser le chat
    }
    return "";
  });

  // 2. Masquer un bloc <iris-edit> encore ouvert pendant le streaming
  const openIdx = visible.search(/<iris-edit\b/i);
  const hasPendingEditTag = openIdx !== -1;
  if (hasPendingEditTag) {
    visible = visible.slice(0, openIdx);
  }

  return {
    visibleText: visible.replace(/\n{3,}/g, "\n\n").trim(),
    edits,
    hasPendingEditTag,
  };
}
