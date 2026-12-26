"use client";

import React, { useState } from "react";
import { Check, X, Sparkles, ChevronDown, ChevronUp } from "lucide-react";

export interface PendingStudioDiff {
  messageId: number;
  chapterIndex: number;
  chapterTitle: string;
  operation: "replace_passage" | "insert_after" | "append_section" | "full_rewrite";
  summary: string;
  beforeHtml: string;
  afterHtml: string;
  previousContent: string;
  proposedContent: string;
  /** true = déjà appliqué en live dans l'éditeur (boutons Garder / Annuler) ; false = en attente (Accepter / Refuser). */
  appliedLive?: boolean;
}

interface StudioDiffBannerProps {
  diff: PendingStudioDiff;
  onAccept: () => void;
  onReject: () => void;
}

function stripTags(html: string): string {
  return (html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const OP_LABEL: Record<PendingStudioDiff["operation"], string> = {
  replace_passage: "Modification ciblée",
  insert_after: "Insertion dans le texte",
  append_section: "Nouvelle section ajoutée",
  full_rewrite: "Réécriture du chapitre",
};

/**
 * Barre de validation Diff Live (inspirée de Claude / Cursor) affichée
 * directement au-dessus du manuscrit lorsqu'Iris propose une édition.
 */
export default function StudioDiffBanner({
  diff,
  onAccept,
  onReject,
}: StudioDiffBannerProps) {
  const [expanded, setExpanded] = useState(true);
  const beforeText = stripTags(diff.beforeHtml);
  const afterText = stripTags(diff.afterHtml);

  return (
    <div className="mx-3 sm:mx-6 mt-2.5 mb-1 rounded-2xl border border-emerald-300/80 dark:border-emerald-800 bg-white dark:bg-neutral-900 shadow-lg overflow-hidden z-30 shrink-0 animate-in fade-in slide-in-from-top-2 duration-200">
      <div className="px-4 py-2.5 bg-gradient-to-r from-emerald-50 via-white to-orange-50/60 dark:from-emerald-950/40 dark:via-neutral-900 dark:to-orange-950/20 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold uppercase tracking-wider shrink-0">
            <Sparkles className="w-3 h-3" />
            {OP_LABEL[diff.operation]}
          </span>
          <span className="text-xs font-extrabold text-neutral-900 dark:text-neutral-100 truncate">
            {diff.chapterTitle}
          </span>
          {diff.summary && (
            <span className="hidden md:inline text-xs text-neutral-500 dark:text-neutral-400 truncate">
              — {diff.summary}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            title={expanded ? "Réduire l'aperçu du diff" : "Afficher l'aperçu du diff"}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onReject}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 text-red-700 dark:text-red-300 text-xs font-bold transition-all cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{diff.appliedLive ? "Annuler" : "Refuser"}</span>
          </button>

          <button
            type="button"
            onClick={onAccept}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{diff.appliedLive ? "Garder" : "Accepter"}</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3 max-h-48 overflow-y-auto bg-neutral-50/60 dark:bg-neutral-950/40 text-xs">
          {beforeText ? (
            <div className="rounded-xl border border-red-200/80 dark:border-red-900/40 bg-red-50/60 dark:bg-red-950/20 p-3 space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-600 dark:text-red-400">
                Avant
              </div>
              <p className="text-neutral-700 dark:text-neutral-300 line-through decoration-red-400/70 leading-relaxed whitespace-pre-wrap">
                {beforeText.slice(0, 600)}
                {beforeText.length > 600 ? "…" : ""}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-neutral-200/80 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 flex items-center justify-center text-neutral-400 italic">
              Nouveau contenu ajouté au chapitre (aucun texte supprimé)
            </div>
          )}

          <div className="rounded-xl border border-emerald-200/90 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/25 p-3 space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Proposition d&apos;Iris
            </div>
            <p className="text-neutral-900 dark:text-neutral-100 leading-relaxed whitespace-pre-wrap font-medium">
              {afterText.slice(0, 800)}
              {afterText.length > 800 ? "…" : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
