import type { SupabaseClient } from "@supabase/supabase-js";

/** Compte les mots d'un contenu HTML sans compter les balises. */
export function countHtmlWords(html: string | null | undefined): number {
  if (!html) return 0;
  const plain = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain ? plain.split(" ").filter(Boolean).length : 0;
}

const OUTLINE_TITLE_RE = /^\s*(sommaire|table des mati)/i;

/**
 * Recalcule et synchronise `projects.word_count` depuis les chapitres réels du projet
 * (hors chapitre-sommaire/plan), afin que le tableau de bord et la fiche livre
 * affichent toujours un compteur exact plutôt que 0.
 */
export async function syncProjectWordCount(
  db: SupabaseClient,
  projectId: string
): Promise<number> {
  try {
    const { data: rows, error } = await db
      .from("chapters")
      .select("title, content, word_count")
      .eq("project_id", projectId);

    if (error || !rows) return 0;

    const totalWords = rows.reduce((sum, row) => {
      if (OUTLINE_TITLE_RE.test(String(row.title || ""))) return sum;
      const computed =
        typeof row.content === "string" && row.content.length > 0
          ? countHtmlWords(row.content)
          : Number(row.word_count) || 0;
      return sum + computed;
    }, 0);

    await db
      .from("projects")
      .update({
        word_count: totalWords,
        updated_at: new Date().toISOString(),
      })
      .eq("id", projectId);

    return totalWords;
  } catch (err) {
    console.warn("[syncProjectWordCount] Échec non bloquant:", err);
    return 0;
  }
}
