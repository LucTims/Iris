"use client";

import React from "react";
import { X, BookOpen, Download } from "lucide-react";
import { bookTocEntries, printableChapters } from "@/lib/export/bookStructure";

interface PreviewChapter {
  id: number | string;
  number: number;
  title: string;
  content: string;
}

interface FullBookPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  author?: string;
  coverUrl?: string | null;
  workType?: string | null;
  chapters: PreviewChapter[];
  onOpenExport: () => void;
  onSelectChapter?: (index: number) => void;
}

/**
 * Aperçu non destructif du livre complet :
 * Couverture composite + Page de titre + Sommaire dynamique cliquable + Tous les chapitres.
 * Ne détruit jamais l'organisation multi-chapitres en base.
 */
export default function FullBookPreviewModal({
  isOpen,
  onClose,
  title,
  subtitle,
  author,
  coverUrl,
  workType,
  chapters,
  onOpenExport,
}: FullBookPreviewModalProps) {
  if (!isOpen) return null;

  const bodyChapters = printableChapters(chapters, workType);
  const toc = bookTocEntries(chapters, workType);

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/75 backdrop-blur-sm flex flex-col">
      {/* Top Bar */}
      <div className="h-14 px-4 sm:px-8 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen className="w-5 h-5 text-secondary shrink-0" />
          <div className="min-w-0">
            <h2 className="font-heading font-extrabold text-sm text-neutral-900 dark:text-neutral-100 truncate">
              Aperçu du Livre Complet — {title}
            </h2>
            <p className="text-[11px] text-neutral-500">
              {bodyChapters.length} chapitre{bodyChapters.length > 1 ? "s" : ""} structuré{bodyChapters.length > 1 ? "s" : ""} · Sommaire synchronisé
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenExport();
            }}
            className="inline-flex items-center gap-1.5 bg-secondary hover:bg-orange-600 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter PDF / EPUB</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Book Pages */}
      <div className="flex-1 overflow-y-auto py-8 px-4 space-y-8">
        {/* Cover Page */}
        {coverUrl && (
          <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-2xl overflow-hidden border border-neutral-200 flex justify-center p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverUrl}
              alt={`Couverture de ${title}`}
              className="max-h-[680px] rounded-xl shadow-lg object-contain"
            />
          </div>
        )}

        {/* Title Page */}
        <div className="max-w-2xl mx-auto bg-white text-neutral-900 rounded-2xl shadow-xl border border-neutral-200 p-12 sm:p-16 text-center space-y-6">
          <div className="h-1 w-14 bg-secondary mx-auto rounded-full" />
          <h1 className="font-heading font-black text-3xl sm:text-4xl tracking-tight text-neutral-900">
            {title}
          </h1>
          {subtitle && (
            <p className="text-base sm:text-lg text-neutral-600 font-medium max-w-lg mx-auto">
              {subtitle}
            </p>
          )}
          {author && (
            <p className="pt-8 text-sm font-bold uppercase tracking-widest text-neutral-500">
              {author}
            </p>
          )}
        </div>

        {/* Dynamic Table of Contents */}
        {toc.length > 0 && (
          <div className="max-w-2xl mx-auto bg-white text-neutral-900 rounded-2xl shadow-xl border border-neutral-200 p-10 sm:p-14 space-y-6">
            <h2 className="font-heading font-extrabold text-2xl border-b border-neutral-200 pb-3">
              Sommaire
            </h2>
            <ol className="space-y-3">
              {toc.map((entry, idx) => (
                <li key={idx} className="space-y-1">
                  <a
                    href={`#preview-chapter-${idx}`}
                    className="flex items-baseline gap-2 font-bold text-sm text-neutral-900 hover:text-secondary transition-colors"
                  >
                    {entry.label && (
                      <span className="text-xs font-mono uppercase text-secondary shrink-0">
                        {entry.label} ·
                      </span>
                    )}
                    <span>{entry.title}</span>
                  </a>
                  {entry.sections.length > 0 && (
                    <ul className="pl-5 space-y-0.5 text-xs text-neutral-500 list-disc">
                      {entry.sections.map((s, sIdx) => (
                        <li key={sIdx}>{s}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Chapters */}
        {bodyChapters.map((chap, idx) => (
          <article
            key={idx}
            id={`preview-chapter-${idx}`}
            className="max-w-2xl mx-auto bg-white text-neutral-900 rounded-2xl shadow-xl border border-neutral-200 p-10 sm:p-14 prose prose-neutral max-w-none"
          >
            <div dangerouslySetInnerHTML={{ __html: chap.content || `<h1>${chap.title}</h1><p><em>Chapitre en cours de rédaction…</em></p>` }} />
          </article>
        ))}
      </div>
    </div>
  );
}
