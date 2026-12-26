"use client";

import { useState } from "react";
import {
  BESTSELLER_TEMPLATES,
  type BestsellerTemplate,
} from "@/lib/book/bestsellerTemplates";
import {
  MessageSquare,
  Briefcase,
  Wallet,
  GraduationCap,
  BookOpen,
  Sparkles,
  Check,
  SlidersHorizontal,
  ArrowRight,
  ChevronDown,
  Flame,
} from "lucide-react";

interface BestsellerTemplatesGalleryProps {
  launchingSlug: string | null;
  onQuickLaunch: (template: BestsellerTemplate) => void;
  onCustomize: (template: BestsellerTemplate) => void;
  onSwitchToChat: () => void;
}

const ICONS = {
  MessageSquare,
  Briefcase,
  Wallet,
  GraduationCap,
  BookOpen,
};

export default function BestsellerTemplatesGallery({
  launchingSlug,
  onQuickLaunch,
  onCustomize,
  onSwitchToChat,
}: BestsellerTemplatesGalleryProps) {
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-4 sm:px-0">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF3F1] border border-[#F4C5BC]/60 text-[#C84B31] font-bold text-[11px] uppercase tracking-wider mb-2">
            <Flame className="w-3.5 h-3.5" />
            <span>Modèles prêts à vendre</span>
          </span>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-neutral-900 dark:text-neutral-100 leading-tight">
            Lancez un ebook best-seller en 1 clic
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-1 max-w-2xl">
            Choisissez l&apos;un des sujets qui se vendent le mieux en Afrique francophone (Chariow, WhatsApp, Amazon KDP). Titre, public cible, consignes FCFA et structure sont déjà calibrés.
          </p>
        </div>

        <button
          type="button"
          onClick={onSwitchToChat}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-[#C84B31]/50 text-xs font-bold text-neutral-800 dark:text-neutral-200 shadow-2xs transition-all cursor-pointer shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#C84B31]" />
          <span>Autre idée ? Discuter avec Iris</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 px-4 sm:px-0">
        {BESTSELLER_TEMPLATES.map((tpl) => {
          const Icon = ICONS[tpl.iconName] || BookOpen;
          const isLaunching = launchingSlug === tpl.slug;
          const isExpanded = expandedSlug === tpl.slug;

          return (
            <div
              key={tpl.slug}
              className={`bg-white dark:bg-neutral-900 rounded-2xl border transition-all flex flex-col justify-between overflow-hidden shadow-2xs hover:shadow-md ${
                tpl.viralTag
                  ? "border-[#F4C5BC]/80 dark:border-orange-900/50 hover:border-[#C84B31]"
                  : "border-neutral-200/80 dark:border-neutral-800 hover:border-neutral-300"
              }`}
            >
              <div>
                {/* Top visual bar */}
                <div className={`h-1.5 w-full bg-gradient-to-r ${tpl.accentFrom} ${tpl.accentTo}`} />

                <div className="p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-10 h-10 rounded-xl bg-gradient-to-br ${tpl.accentFrom} ${tpl.accentTo} text-white flex items-center justify-center shadow-xs shrink-0`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {tpl.viralTag && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-50 dark:bg-orange-950/50 border border-orange-200/80 dark:border-orange-800 text-[#C84B31] text-[10px] font-bold uppercase tracking-wide">
                          <Flame className="w-2.5 h-2.5" />
                          {tpl.badge}
                        </span>
                      )}
                      {!tpl.viralTag && (
                        <span className="px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 text-[10px] font-bold uppercase tracking-wide">
                          {tpl.badge}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h2 className="font-heading font-extrabold text-base text-neutral-900 dark:text-neutral-100 leading-snug">
                      {tpl.title}
                    </h2>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 line-clamp-2 leading-relaxed">
                      {tpl.subtitle}
                    </p>
                  </div>

                  {/* Metadata pills */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                      {tpl.targetPages}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-900">
                      Prix conseillé : {tpl.estimatedPriceFcfa}
                    </span>
                  </div>

                  {/* Key highlights */}
                  <ul className="space-y-1.5 pt-1">
                    {tpl.highlights.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-xs text-neutral-700 dark:text-neutral-300 leading-snug"
                      >
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Expandable sample chapters */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setExpandedSlug(isExpanded ? null : tpl.slug)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-500 hover:text-[#C84B31] transition-colors cursor-pointer"
                    >
                      <span>Voir un aperçu du plan ({tpl.sampleChapters.length} chapitres)</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                      />
                    </button>
                    {isExpanded && (
                      <ol className="mt-2 space-y-1 pl-4 list-decimal text-[11px] text-neutral-600 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl p-3 border border-neutral-100 dark:border-neutral-800">
                        {tpl.sampleChapters.map((ch) => (
                          <li key={ch} className="leading-snug">
                            {ch}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="px-5 pb-5 pt-2 flex items-center gap-2">
                <button
                  type="button"
                  disabled={launchingSlug !== null}
                  onClick={() => onQuickLaunch(tpl)}
                  className="flex-1 bg-[#C84B31] hover:bg-[#B83E26] text-white text-xs font-bold py-2.5 px-3 rounded-xl shadow-2xs hover:shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isLaunching ? (
                    <>
                      <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                      <span>Création…</span>
                    </>
                  ) : (
                    <>
                      <span>Créer en 1 clic</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={launchingSlug !== null}
                  onClick={() => onCustomize(tpl)}
                  className="px-3 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/50 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  title="Modifier le titre, la longueur ou le public avant de créer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Adapter</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
