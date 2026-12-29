"use client";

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
  ArrowRight,
} from "lucide-react";

interface BestsellerTemplatesGalleryProps {
  launchingSlug: string | null;
  onQuickLaunch: (template: BestsellerTemplate) => void;
  onSwitchToChat: () => void;
}

const ICONS = {
  MessageSquare,
  Briefcase,
  Wallet,
  GraduationCap,
  BookOpen,
};

const COVER_STYLES: Record<
  string,
  { bg: string; accent: string; label: string }
> = {
  whatsapp: {
    bg: "from-emerald-900 via-emerald-800 to-teal-950",
    accent: "text-emerald-300",
    label: "GUIDE PRATIQUE",
  },
  services: {
    bg: "from-neutral-900 via-stone-800 to-[#7A2414]",
    accent: "text-orange-300",
    label: "BUSINESS",
  },
  epargne: {
    bg: "from-amber-950 via-amber-900 to-stone-950",
    accent: "text-amber-300",
    label: "FINANCES",
  },
  expertise: {
    bg: "from-slate-900 via-indigo-950 to-violet-950",
    accent: "text-indigo-300",
    label: "EBOOK",
  },
  roman: {
    bg: "from-rose-950 via-stone-900 to-neutral-950",
    accent: "text-rose-300",
    label: "ROMAN",
  },
};

export default function BestsellerTemplatesGallery({
  launchingSlug,
  onQuickLaunch,
  onSwitchToChat,
}: BestsellerTemplatesGalleryProps) {
  return (
    <div className="w-full max-w-6xl mx-auto space-y-6">
      {/* En-tête sobre */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-neutral-900 dark:text-neutral-100 tracking-tight">
            Templates
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Choisissez un modèle prêt à l&apos;emploi et commencez votre livre en un clic.
          </p>
        </div>

        <button
          type="button"
          onClick={onSwitchToChat}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-[#C84B31]/50 text-xs font-bold text-neutral-800 dark:text-neutral-200 shadow-2xs transition-all cursor-pointer shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#C84B31]" />
          <span>Créer avec Iris Chat</span>
        </button>
      </div>

      {/* Grille épurée : Couverture + Titre + Description + 1 bouton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {BESTSELLER_TEMPLATES.map((tpl) => {
          const Icon = ICONS[tpl.iconName] || BookOpen;
          const cover = COVER_STYLES[tpl.slug] || COVER_STYLES.expertise;
          const isLaunching = launchingSlug === tpl.slug;

          return (
            <div
              key={tpl.slug}
              className="group bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 hover:border-[#C84B31]/60 shadow-2xs hover:shadow-md transition-all flex flex-col overflow-hidden"
            >
              {/* Encadré visuel avec exemple de couverture 3D */}
              <div className="h-56 bg-gradient-to-b from-neutral-50 to-neutral-100/70 dark:from-neutral-800/60 dark:to-neutral-900/80 border-b border-neutral-100 dark:border-neutral-800 relative flex items-center justify-center overflow-hidden">
                <div className="relative w-[116px] h-[168px] group-hover:-translate-y-1.5 group-hover:scale-[1.03] transition-all duration-300 ease-out">
                  {/* Ombre douce sous le livre */}
                  <div className="absolute -bottom-2.5 left-3 right-0 h-5 bg-black/25 blur-lg rounded-full" />

                  {/* Tranche des pages à droite */}
                  <div className="absolute top-[2%] bottom-[2%] right-[-5px] w-[5px] bg-[#f4f4f5] border-y border-r border-neutral-300 rounded-r-sm z-0" />

                  {/* Couverture exemple */}
                  <div
                    className={`relative w-full h-full rounded-r-md rounded-l-[3px] overflow-hidden border border-black/15 shadow-[2px_4px_12px_rgba(0,0,0,0.2)] z-10 bg-gradient-to-br ${cover.bg} p-3 flex flex-col justify-between text-white`}
                  >
                    {/* Pli de reliure à gauche */}
                    <div className="absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/35 via-black/10 to-transparent pointer-events-none" />
                    <div className="absolute inset-y-0 left-[2px] w-[1px] bg-white/25 pointer-events-none" />

                    {/* Haut de couverture : badge discret + icône */}
                    <div className="flex items-center justify-between gap-1 pl-1">
                      <span
                        className={`text-[7px] font-extrabold uppercase tracking-[0.14em] ${cover.accent}`}
                      >
                        {cover.label}
                      </span>
                      <Icon className={`w-3 h-3 opacity-80 ${cover.accent}`} />
                    </div>

                    {/* Titre central façon couverture publiée */}
                    <div className="pl-1 space-y-1.5 my-auto">
                      <div className="w-5 h-[1.5px] bg-white/40 rounded-full" />
                      <p className="font-heading font-extrabold text-[11px] leading-[1.2] tracking-tight text-white line-clamp-4">
                        {tpl.title}
                      </p>
                    </div>

                    {/* Pied de couverture */}
                    <div className="pl-1 pt-1 border-t border-white/15 flex items-center justify-between">
                      <span className="text-[7px] font-semibold uppercase tracking-widest text-white/60">
                        Iris Édition
                      </span>
                      <span className="w-1.5 h-1.5 rounded-full bg-white/40" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Corps minimaliste : Titre + 1 description + 1 bouton */}
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <h2 className="font-heading font-extrabold text-base text-neutral-900 dark:text-neutral-100 leading-snug line-clamp-2 group-hover:text-[#C84B31] transition-colors">
                    {tpl.title}
                  </h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed line-clamp-2">
                    {tpl.subtitle}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={launchingSlug !== null}
                  onClick={() => onQuickLaunch(tpl)}
                  className="w-full bg-[#C84B31] hover:bg-[#B83E26] text-white text-xs font-bold py-2.5 px-4 rounded-xl shadow-2xs hover:shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isLaunching ? (
                    <>
                      <span className="material-symbols-outlined text-sm animate-spin">
                        progress_activity
                      </span>
                      <span>Création en cours…</span>
                    </>
                  ) : (
                    <>
                      <span>Utiliser ce template</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
