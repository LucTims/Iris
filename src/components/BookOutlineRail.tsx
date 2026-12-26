"use client";

import React from "react";
import { BookOpen, Plus, Eye, FileText, CheckCircle2, CircleDashed, Sparkles } from "lucide-react";

export interface OutlineChapterItem {
  id: number | string;
  number: number;
  title: string;
  content: string;
  status: "Brouillon" | "En cours" | "Terminé";
}

interface BookOutlineRailProps {
  chapters: OutlineChapterItem[];
  activeIndex: number;
  onSelectChapter: (index: number) => void;
  onAddChapter: () => void;
  onOpenFullPreview: () => void;
  totalBookWords: number;
}

function countWords(html: string): number {
  const plain = (html || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  return plain ? plain.split(" ").filter(Boolean).length : 0;
}

/**
 * Barre horizontale / tiroir de structure multi-chapitres :
 * garde tous les chapitres séparés, lisibles et navigables en 1 clic,
 * avec aperçu non destructif du livre complet.
 */
export default function BookOutlineRail({
  chapters,
  activeIndex,
  onSelectChapter,
  onAddChapter,
  onOpenFullPreview,
  totalBookWords,
}: BookOutlineRailProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 border-b border-neutral-200/80 dark:border-neutral-800 px-3 sm:px-5 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider shrink-0 pr-2 border-r border-neutral-200 dark:border-neutral-800">
        <BookOpen className="w-3.5 h-3.5 text-secondary" />
        <span className="hidden sm:inline">Chapitres ({chapters.length})</span>
        <span className="sm:hidden">{chapters.length}</span>
      </div>

      <div className="flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto no-scrollbar py-0.5">
        {chapters.map((ch, idx) => {
          const isActive = idx === activeIndex;
          const words = countWords(ch.content);
          const isOutline = /^\s*(sommaire|table des mati)/i.test(ch.title || "");
          const isWritten = words >= 30;
          return (
            <button
              key={String(ch.id)}
              type="button"
              onClick={() => onSelectChapter(idx)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 max-w-[210px] cursor-pointer border ${
                isActive
                  ? "bg-[#FDF3F1] dark:bg-orange-950/40 border-[#F4C5BC] dark:border-orange-800 text-[#C84B31] dark:text-orange-300 shadow-2xs"
                  : "bg-neutral-50 dark:bg-neutral-800/50 border-neutral-200/70 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              }`}
              title={`${ch.title} (${words} mots)`}
            >
              {isOutline ? (
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : isWritten ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <CircleDashed className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              )}
              <span className="truncate">{ch.title}</span>
              {!isOutline && words > 0 && (
                <span className="text-[10px] font-mono opacity-70 shrink-0">{words}</span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={onAddChapter}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 hover:border-secondary text-neutral-500 hover:text-secondary text-xs font-bold transition-colors shrink-0 cursor-pointer"
          title="Ajouter un nouveau chapitre"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Chapitre</span>
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0 pl-2 border-l border-neutral-200 dark:border-neutral-800">
        <span className="hidden xl:inline-flex items-center gap-1 text-[11px] font-mono font-bold text-neutral-500">
          <FileText className="w-3.5 h-3.5" />
          {totalBookWords.toLocaleString("fr-FR")} mots
        </span>

        <button
          type="button"
          onClick={onOpenFullPreview}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:opacity-90 text-xs font-bold transition-all cursor-pointer shrink-0"
          title="Lire le livre assemblé (couverture, sommaire dynamique et tous les chapitres) sans fusionner vos chapitres"
        >
          <Eye className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Aperçu Livre</span>
        </button>
      </div>
    </div>
  );
}
