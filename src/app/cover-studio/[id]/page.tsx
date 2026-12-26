"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { useUser } from "@/hooks/useUser";
import { IrisMark } from "@/components/IrisLogo";
import {
  COVER_TEMPLATES,
  getCoverTemplate,
  renderCoverToCanvas,
  type CoverTemplateId,
} from "@/lib/cover/coverCompositor";

const ExportBookModal = dynamic(() => import("@/components/ExportBookModal"), { ssr: false });

export default function CoverStudioEditorPage() {
  const params = useParams();
  const projectId = params.id as string;
  const { displayName, displayEmail, signOut } = useUser();
  const userInitials = displayName ? displayName.substring(0, 2).toUpperCase() : "AU";
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const router = useRouter();
  // Ouvert depuis l'éditeur (bouton « Créer la couverture ») : on y renvoie
  // l'auteur une fois la couverture appliquée. Chemin interne uniquement.
  const returnParam = useSearchParams()?.get("returnTo") || "";
  const returnTo = returnParam.startsWith("/") && !returnParam.startsWith("//") ? returnParam : null;

  // Cover customizer state
  const [title, setTitle] = useState("Chargement...");
  const [subtitle, setSubtitle] = useState("");
  const [author, setAuthor] = useState(displayName || "Auteur");
  const [badgeText, setBadgeText] = useState("GUIDE PRATIQUE");
  const [templateId, setTemplateId] = useState<CoverTemplateId>("bestseller-business");
  const [showTypography, setShowTypography] = useState(true);
  const [accentColor, setAccentColor] = useState("#F95738");
  const [bgColor, setBgColor] = useState("#0D0D0E");
  const [isApplying, setIsApplying] = useState(false);

  // New States for the Refactor
  const [coverMode, setCoverMode] = useState<"ai" | "upload" | "styles">("ai");
  // Moteur d'image : "free" (Pollinations/HF, 20 pièces) ou "premium" (Gemini/OpenAI, 200 pièces).
  const [coverEngine, setCoverEngine] = useState<"free" | "premium">("free");
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [previewAngle, setPreviewAngle] = useState<"face" | "iso-left" | "iso-right">("face");
  const [showAutoConfirm, setShowAutoConfirm] = useState(false);

  const [promptText, setPromptText] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  // La couverture a-t-elle été appliquée au livre (cover_url en base) ?
  const [coverApplied, setCoverApplied] = useState(false);
  const [appliedCoverUrl, setAppliedCoverUrl] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [unappliedCoverModalOpen, setUnappliedCoverModalOpen] = useState(false);
  const [successMessageOpen, setSuccessMessageOpen] = useState(false);

  // Dès que la couverture (image ou style) change, elle n'est plus « appliquée ».
  useEffect(() => {
    setCoverApplied(false);
  }, [coverImage, bgColor, accentColor, title, subtitle, author, badgeText, templateId, showTypography]);


  useEffect(() => {
    // Fetch the project data to prepopulate the cover details
    const fetchProject = async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`);
        if (res.ok) {
          const data = await res.json();
          const p = data.project;
          if (p) {
            setTitle(p.title || "Titre du livre");
            setSubtitle(p.subtitle || "");
            if (p.author) setAuthor(p.author);
            if (p.category) {
              const cat = String(p.category).toLowerCase();
              if (cat.includes("roman") || cat.includes("fiction")) {
                setTemplateId("roman-litteraire");
                setBadgeText("ROMAN");
              } else if (cat.includes("guide")) {
                setTemplateId("guide-moderne");
                setBadgeText("GUIDE PRATIQUE");
              } else {
                setBadgeText(String(p.category).toUpperCase().slice(0, 24));
              }
            }
            // Ré-hydrate la couverture déjà appliquée pour qu'elle persiste
            // d'une visite à l'autre (avant, le studio l'oubliait au rechargement).
            if (p.cover_url) {
              setCoverImage(p.cover_url);
              setAppliedCoverUrl(p.cover_url);
            }
          }
        }
      } catch (error) {
        console.error("Erreur chargement projet:", error);
      }
    };
    if (projectId) {
      fetchProject();
    }
  }, [projectId]);

  const activeTemplate = getCoverTemplate(templateId);

  const selectTemplate = (id: CoverTemplateId) => {
    const tpl = getCoverTemplate(id);
    setTemplateId(id);
    setBgColor(tpl.bg);
    setAccentColor(tpl.accent);
    if (!badgeText.trim()) setBadgeText(tpl.defaultBadge);
  };

  // Appelle la vraie route de génération d'image. `auto` = laisse le serveur
  // construire le prompt depuis les métadonnées du livre (sinon on envoie la
  // consigne saisie). `engine` : "free" (Pollinations, gratuit) ou "premium"
  // (Imagen, facturé en pièces).
  const runCoverGeneration = async (opts: { auto: boolean }) => {
    const customPrompt = promptText.trim();
    setIsGenerating(true);
    try {
      const res = await fetch("/api/generate-cover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          engine: coverEngine,
          prompt: opts.auto ? undefined : customPrompt || undefined,
        }),
      });
      if (res.status === 402) {
        alert(
          coverEngine === "premium"
            ? "Pièces insuffisantes pour une couverture premium (200 pièces). Choisissez le mode standard (20 pièces) ou rechargez votre solde."
            : "Pièces insuffisantes pour une couverture standard (20 pièces). Rechargez votre solde."
        );
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) {
        // `detail` liste le motif d'échec de CHAQUE moteur. Sans lui, une clé
        // d'API manquante restait invisible et l'auteur ne voyait qu'un
        // « réessayez » qui ne marchait jamais.
        if (Array.isArray(data?.detail) && data.detail.length > 0) {
          console.error("[cover-studio] moteurs d'image en échec:", data.detail);
        }
        alert(data?.error || "La génération de la couverture a échoué. Réessayez.");
        return;
      }
      setCoverImage(data.url);
      // Le serveur ne facture le premium que si un moteur premium a vraiment
      // produit l'image. On prévient l'auteur quand il a reçu l'image gratuite.
      if (data.downgraded) {
        alert(
          "Les moteurs premium sont momentanément indisponibles : une couverture en qualité standard a été générée et seul le tarif standard (20 pièces) a été débité."
        );
      }
    } catch (err) {
      console.error("Erreur génération couverture:", err);
      alert("Une erreur réseau est survenue pendant la génération.");
    } finally {
      setIsGenerating(false);
      setShowAutoConfirm(false);
    }
  };

  const handleGenerateAI = () => runCoverGeneration({ auto: false });
  const handleAutoGenerate = () => runCoverGeneration({ auto: true });

  const renderCompositeCoverCanvas = async () =>
    renderCoverToCanvas({
      templateId,
      title,
      subtitle,
      author: author || displayName || "",
      badge: badgeText,
      bgColor,
      accentColor,
      coverImageUrl: coverImage,
      showTypography,
      width: 1600,
      height: 2400,
    });

  const handleDownloadHD = async () => {
    try {
      const canvas = await renderCompositeCoverCanvas();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Rendu PNG impossible");
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `Couverture_${(title || "Livre").replace(/\s+/g, "_")}.png`;
      link.href = objectUrl;
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      console.error("Erreur téléchargement HD:", err);
      if (coverImage) window.open(coverImage, "_blank");
    }
  };

  // Applique la couverture composite HD au livre : rend le canvas (illustration IA +
  // typographie + gabarit), l'envoie vers Supabase Storage (bucket `covers`) pour ne
  // jamais stocker de gros base64 en base, puis enregistre l'URL publique dans `projects.cover_url`.
  const handleApplyToBook = async (opts?: { silent?: boolean }): Promise<string | null> => {
    if (!projectId) {
      alert("Erreur: Aucun projet sélectionné. Veuillez ouvrir ce studio depuis un projet spécifique.");
      return null;
    }

    setIsApplying(true);
    try {
      let coverUrl = coverImage || "";

      // Si on affiche les textes sur la couverture ou si aucune image distante n'existe,
      // on compose la couverture HD finale et on l'envoie sur Supabase Storage (`covers`).
      if (showTypography || !coverUrl || coverUrl.startsWith("data:")) {
        const canvas = await renderCompositeCoverCanvas();
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.92)
        );
        if (blob) {
          const form = new FormData();
          form.append("file", blob, `cover-${projectId}.jpg`);
          form.append("bucket", "covers");
          const uploadRes = await fetch("/api/upload-image", { method: "POST", body: form });
          const uploadData = await uploadRes.json().catch(() => null);
          if (uploadRes.ok && uploadData?.url) {
            coverUrl = uploadData.url;
          } else if (!coverUrl) {
            throw new Error(uploadData?.error || "Échec de l'envoi de la couverture.");
          }
        }
      }

      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cover_url: coverUrl })
      });

      if (res.ok) {
        setAppliedCoverUrl(coverUrl);
        setCoverApplied(true);
        if (!opts?.silent) {
          setSuccessMessageOpen(true);
          setTimeout(() => setSuccessMessageOpen(false), 3500);
          if (returnTo) setTimeout(() => router.push(returnTo), 1200);
        }
        return coverUrl;
      } else {
        const data = await res.json().catch(() => ({}));
        alert(`Erreur: ${data.error || "impossible d'appliquer la couverture."}`);
        return null;
      }
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Erreur de connexion.");
      return null;
    } finally {
      setIsApplying(false);
    }
  };

  // Flux « Télécharger le Livre Complet » depuis le studio de couverture :
  // 1) si la couverture n'a pas été appliquée, on le signale et on propose de
  //    l'appliquer ; 2) puis on ouvre le popup de choix du format (EPUB/PDF/DOCX…).
  const handleDownloadBook = async () => {
    if (!coverApplied) {
      setDownloadModalOpen(false);
      setUnappliedCoverModalOpen(true);
      return;
    }
    setDownloadModalOpen(false);
    setExportOpen(true);
  };

  const getTransformStyle = () => {
    switch (previewAngle) {
      case "iso-left": return "rotateY(-25deg) rotateX(10deg)";
      case "iso-right": return "rotateY(25deg) rotateX(10deg)";
      case "face":
      default: return "rotateY(0deg) rotateX(0deg)";
    }
  };

  return (
    <div className="bg-[#F9FAFB] font-body text-neutral-900 dark:text-neutral-100 flex flex-col md:flex-row h-screen overflow-hidden">
      {/* GLOBAL REUSABLE SIDEBAR */}
      <Sidebar />

      {/* MAIN CONTENT */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="bg-[#F9FAFB] sticky top-0 z-30 h-16 px-4 md:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            {returnTo ? (
              <Link href={returnTo} className="flex items-center gap-1.5 text-xs font-bold text-white bg-[#C84B31] hover:bg-[#B83E26] px-3 py-2 rounded-xl transition-all">
                <span className="material-symbols-outlined text-base">arrow_back</span>
                <span>Retour à l&apos;éditeur</span>
              </Link>
            ) : (
              <Link href="/cover-studio" className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:text-neutral-100 bg-neutral-100 dark:bg-neutral-800 px-3 py-2 rounded-xl transition-all">
                <span className="material-symbols-outlined text-base">arrow_back</span>
                <span>Hub Studio</span>
              </Link>
            )}
            <h1 className="font-heading font-extrabold text-xl text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary">palette</span>
              <span>Éditeur de Couverture</span>
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setDownloadModalOpen(true)}
              className="bg-secondary hover:bg-orange-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">download</span>
              <span className="hidden sm:inline">Télécharger HD</span>
            </button>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="w-9 h-9 rounded-full bg-orange-100 border border-orange-300 flex items-center justify-center text-secondary font-extrabold font-heading text-sm cursor-pointer hover:ring-2 hover:ring-orange-300 transition-all"
              >
                {userInitials}
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-neutral-200 dark:border-neutral-800 py-2 z-50">
                  <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800">
                    <p className="font-heading font-bold text-sm text-neutral-900 dark:text-neutral-100">{displayName}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{displayEmail}</p>
                  </div>
                  <div className="py-1">
                    <Link href="/dashboard" className="flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:bg-neutral-800/50">
                      <span className="material-symbols-outlined text-base text-neutral-400">dashboard</span>
                      <span>Tableau de bord</span>
                    </Link>
                    <Link href="/profile" className="flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:bg-neutral-800/50">
                      <span className="material-symbols-outlined text-base text-neutral-400">person</span>
                      <span>Mon Profil</span>
                    </Link>
                    <Link href="/settings" className="flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:bg-neutral-800/50">
                      <span className="material-symbols-outlined text-base text-neutral-400">settings</span>
                      <span>Paramètres</span>
                    </Link>
                  </div>
                  <div className="pt-1 border-t border-neutral-100 dark:border-neutral-800">
                    <button onClick={signOut} className="w-full text-left flex items-center gap-3 px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-50">
                      <span className="material-symbols-outlined text-base text-red-500">logout</span>
                      <span>Se déconnecter</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-10 max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 pb-20 md:pb-10 relative">
          
          {/* Live Preview Screen (Left Column now) */}
          <div 
            className="lg:col-span-7 flex flex-col items-center justify-center bg-neutral-900/90 backdrop-blur-md rounded-3xl p-8 lg:p-12 border border-neutral-800 relative min-h-[600px] overflow-hidden"
            style={{ perspective: "1500px" }}
          >
            <span className="absolute top-4 left-4 bg-white dark:bg-neutral-900/10 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-mono font-bold text-white uppercase tracking-wider z-20">
              Aperçu Haute Définition HD
            </span>

            {/* The Book 3D Mockup Container — Aperçu WYSIWYG identique au rendu HD */}
            <div
              className="w-full max-w-sm aspect-[2/3] rounded-2xl flex flex-col justify-between shadow-2xl relative overflow-hidden transition-transform duration-700 ease-out border border-white/20 bg-cover bg-center"
              style={{
                backgroundColor: bgColor,
                backgroundImage:
                  templateId === "minimaliste-editorial" && showTypography
                    ? "none"
                    : coverImage
                    ? `url(${coverImage})`
                    : `radial-gradient(circle at 80% 18%, ${accentColor}, ${bgColor} 50%, #050506 100%)`,
                transform: getTransformStyle(),
                transformStyle: "preserve-3d",
              }}
            >
              {/* Overlay animé pendant la génération de l'image */}
              {isGenerating && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-neutral-950/70 backdrop-blur-sm animate-fadeIn">
                  <div className="w-14 h-14 rounded-full border-2 border-white/20 border-t-secondary animate-spin"></div>
                  <div className="text-center px-6">
                    <p className="text-white font-heading font-bold text-sm">Création de votre couverture…</p>
                    <p className="text-neutral-300 text-[11px] mt-1">L&apos;illustration apparaîtra ici dans quelques instants.</p>
                  </div>
                </div>
              )}

              {/* Typographie & Gabarit Éditorial (toujours visible par-dessus l'image si showTypography = true) */}
              {showTypography && templateId === "minimaliste-editorial" && (
                <div className="flex flex-col h-full p-6 justify-between" style={{ backgroundColor: bgColor }}>
                  <div className="space-y-1.5 text-left">
                    {badgeText && (
                      <span className="text-[10px] font-mono font-extrabold uppercase tracking-widest block" style={{ color: accentColor }}>
                        {badgeText}
                      </span>
                    )}
                    <h3 className="font-heading font-extrabold text-xl sm:text-2xl leading-tight tracking-tight" style={{ color: activeTemplate.textColor }}>
                      {title || "Titre du livre"}
                    </h3>
                    {subtitle && (
                      <p className="text-xs leading-snug line-clamp-2" style={{ color: activeTemplate.subtextColor }}>
                        {subtitle}
                      </p>
                    )}
                  </div>
                  <div
                    className="w-full flex-1 my-3 rounded-xl overflow-hidden bg-cover bg-center border border-black/10"
                    style={{
                      backgroundImage: coverImage
                        ? `url(${coverImage})`
                        : `linear-gradient(135deg, #1C1917, ${accentColor})`,
                    }}
                  />
                  <div className="text-left">
                    <span className="text-[11px] font-heading font-bold uppercase tracking-wider" style={{ color: activeTemplate.textColor }}>
                      {author || displayName || "Nom de l'auteur"}
                    </span>
                  </div>
                </div>
              )}

              {showTypography && templateId === "guide-moderne" && (
                <div className="relative z-10 flex flex-col justify-end h-full p-5 bg-gradient-to-t from-black/95 via-black/40 to-transparent">
                  <div className="rounded-2xl p-5 bg-neutral-950/80 backdrop-blur-md border border-white/15 space-y-2.5 text-left">
                    {badgeText && (
                      <span className="inline-block text-[9px] font-mono font-extrabold uppercase tracking-widest px-2.5 py-1 rounded-full text-white" style={{ backgroundColor: accentColor }}>
                        {badgeText}
                      </span>
                    )}
                    <h3 className="font-heading font-extrabold text-xl sm:text-2xl text-white leading-tight tracking-tight">
                      {title || "Titre du livre"}
                    </h3>
                    {subtitle && (
                      <p className="text-xs text-neutral-300 font-medium leading-snug line-clamp-2">
                        {subtitle}
                      </p>
                    )}
                    <div className="pt-2 border-t border-white/15">
                      <span className="font-heading font-bold text-xs text-white/95">
                        {author || displayName || "Nom de l'auteur"}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {showTypography && templateId === "bandeau-impact" && (
                <div className="relative z-10 flex flex-col justify-end h-full">
                  <div
                    className="w-full bg-neutral-950/90 px-6 py-5 text-center space-y-2 border-t-4 border-b-2 mb-12"
                    style={{ borderColor: accentColor }}
                  >
                    {badgeText && (
                      <span className="text-[10px] font-mono font-extrabold uppercase tracking-widest block" style={{ color: accentColor }}>
                        {badgeText}
                      </span>
                    )}
                    <h3 className="font-heading font-black text-xl sm:text-2xl text-white uppercase leading-tight tracking-tight">
                      {title || "Titre du livre"}
                    </h3>
                    {subtitle && (
                      <p className="text-xs text-neutral-200 font-medium leading-snug line-clamp-2">
                        {subtitle}
                      </p>
                    )}
                  </div>
                  <div className="absolute bottom-0 inset-x-0 py-3 px-6 bg-gradient-to-t from-black/90 to-transparent text-center">
                    <span className="font-heading font-bold text-xs text-white uppercase tracking-widest">
                      {author || displayName || "Nom de l'auteur"}
                    </span>
                  </div>
                </div>
              )}

              {showTypography &&
                (templateId === "bestseller-business" ||
                  templateId === "roman-litteraire" ||
                  templateId === "heritage-africain") && (
                  <>
                    <div className="absolute inset-0 bg-gradient-to-b from-black/85 via-black/15 to-black/90 pointer-events-none" />
                    {templateId === "heritage-africain" && (
                      <div
                        className="absolute inset-3 border-2 pointer-events-none rounded-xl"
                        style={{ borderColor: accentColor }}
                      />
                    )}
                    <div
                      className={`relative z-10 flex flex-col justify-between h-full p-7 sm:p-8 ${
                        templateId === "bestseller-business" ? "text-left" : "text-center items-center"
                      }`}
                    >
                      <div className="space-y-2.5 w-full">
                        {badgeText && (
                          <div className={`space-y-1.5 ${templateId === "bestseller-business" ? "" : "flex flex-col items-center"}`}>
                            <span className="text-[10px] font-mono font-extrabold uppercase tracking-widest block" style={{ color: accentColor }}>
                              {badgeText}
                            </span>
                            <div className="h-1 w-10 rounded-full" style={{ backgroundColor: accentColor }} />
                          </div>
                        )}
                        <h3
                          className={`font-heading text-2xl sm:text-[26px] leading-tight tracking-tight drop-shadow-lg ${
                            templateId === "bestseller-business"
                              ? "font-black uppercase"
                              : "font-bold font-serif"
                          }`}
                          style={{ color: activeTemplate.textColor }}
                        >
                          {title || "Titre du livre"}
                        </h3>
                        {subtitle && (
                          <p className="text-xs sm:text-sm font-medium leading-snug drop-shadow-md line-clamp-3" style={{ color: activeTemplate.subtextColor }}>
                            {subtitle}
                          </p>
                        )}
                      </div>

                      <div className={`w-full pt-3 space-y-1.5 ${templateId === "bestseller-business" ? "" : "flex flex-col items-center"}`}>
                        <div className="h-0.5 w-8 rounded-full" style={{ backgroundColor: accentColor }} />
                        <span className="font-heading font-bold text-xs sm:text-sm uppercase tracking-widest drop-shadow-sm block" style={{ color: activeTemplate.textColor }}>
                          {author || displayName || "Nom de l'auteur"}
                        </span>
                      </div>
                    </div>
                  </>
                )}
            </div>

            {/* Barre rapide sous l'aperçu : Gabarit + Toggle texte + Appliquer */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5 relative z-20">
              <button
                type="button"
                onClick={() => setShowTypography((v) => !v)}
                className={`text-xs font-bold px-3.5 py-2.5 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer ${
                  showTypography
                    ? "bg-white/15 border-white/25 text-white hover:bg-white/20"
                    : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-white"
                }`}
                title="Afficher ou masquer le titre et l'auteur par-dessus l'illustration"
              >
                <span className="material-symbols-outlined text-base">title</span>
                <span>{showTypography ? "Textes : ON" : "Textes : OFF"}</span>
              </button>

              <button
                onClick={() => handleApplyToBook()}
                disabled={isApplying || isGenerating}
                className="bg-secondary text-white font-bold text-xs px-6 py-2.5 rounded-xl hover:bg-orange-600 transition-all shadow-md flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <span className={`material-symbols-outlined text-base ${isApplying ? "animate-spin" : ""}`}>
                  {isApplying ? "progress_activity" : "check_circle"}
                </span>
                <span>
                  {isApplying
                    ? "Composition & Envoi HD…"
                    : returnTo
                    ? "Appliquer et revenir à l'éditeur"
                    : "Appliquer au Livre"}
                </span>
              </button>
            </div>
          </div>

          {/* Controls Editor (Right Column now) */}
          <div className="lg:col-span-5 flex flex-col space-y-6">
            
            {/* Mode Navigation */}
            <div className="flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 p-1.5 rounded-2xl border border-neutral-200 dark:border-neutral-800">
              <button 
                onClick={() => setCoverMode("ai")}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 ${coverMode === 'ai' ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:text-neutral-300'}`}
              >
                <span className="material-symbols-outlined text-[18px]">smart_toy</span>
                IA & Chat
              </button>
              <button 
                onClick={() => setCoverMode("upload")}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 ${coverMode === 'upload' ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:text-neutral-300'}`}
              >
                <span className="material-symbols-outlined text-[18px]">upload</span>
                Upload
              </button>
              <button 
                onClick={() => setCoverMode("styles")}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 ${coverMode === 'styles' ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:text-neutral-300'}`}
              >
                <span className="material-symbols-outlined text-[18px]">style</span>
                Styles & 3D
              </button>
            </div>

            {/* Mode: AI & Chat */}
            {coverMode === "ai" && (
              <div className="bg-white dark:bg-neutral-900 p-6 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex-1 flex flex-col relative min-h-[400px]">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="font-heading font-extrabold text-base text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <span className="material-symbols-outlined text-amber-500">forum</span>
                    Assistant IA
                  </h2>
                  <div className="flex items-center bg-neutral-100 dark:bg-neutral-800 rounded-lg p-0.5">
                    <button
                      onClick={() => setCoverEngine("free")}
                      className={`text-xs font-bold px-3 py-1.5 rounded-md transition-all ${coverEngine === "free" ? "bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm" : "text-neutral-500 dark:text-neutral-400"}`}
                    >
                      Standard · 20
                    </button>
                    <button
                      onClick={() => setCoverEngine("premium")}
                      className={`text-xs font-bold px-3 py-1.5 rounded-md transition-all flex items-center gap-1 ${coverEngine === "premium" ? "bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm" : "text-neutral-500 dark:text-neutral-400"}`}
                    >
                      <span className="material-symbols-outlined text-[14px]">auto_awesome</span>
                      Premium · 200
                    </button>
                  </div>
                </div>

                <div className="flex-1 mb-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-2xl p-4 border border-neutral-100 dark:border-neutral-800 flex flex-col overflow-y-auto">
                   {isGenerating ? (
                     <div className="m-auto flex flex-col items-center gap-4 text-center">
                       <div className="flex items-end gap-1.5 h-8">
                         <span className="w-2 h-2 rounded-full bg-secondary animate-bounce [animation-delay:-0.3s]"></span>
                         <span className="w-2 h-2 rounded-full bg-secondary animate-bounce [animation-delay:-0.15s]"></span>
                         <span className="w-2 h-2 rounded-full bg-secondary animate-bounce"></span>
                       </div>
                       <div>
                         <p className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                           {coverEngine === "premium" ? "Génération premium en cours…" : "Génération en cours…"}
                         </p>
                         <p className="text-[11px] text-neutral-400 mt-1">
                           La première image peut prendre jusqu'à une minute (démarrage du modèle).
                         </p>
                       </div>
                     </div>
                   ) : (
                     <p className="text-xs text-neutral-400 text-center mt-auto mb-auto">L&apos;IA analyse le titre, le synopsis et les chapitres de votre livre pour créer une couverture fidèle à son histoire. Vous pouvez aussi ajouter une consigne ci-dessous.</p>
                   )}
                </div>

                <div className="space-y-3 mt-auto">
                  <div className="relative">
                    <textarea
                      rows={2}
                      value={promptText}
                      onChange={(e) => setPromptText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (!isGenerating && promptText.trim()) {
                            handleGenerateAI();
                          }
                        }
                      }}
                      placeholder={
                        title && title !== "Chargement..."
                          ? `Guider l'IA pour "${title}" (ex: une silhouette, un élément clé... ou laissez vide pour une scène automatique)`
                          : "Décrivez votre idée (ou laissez vide pour une scène automatique basée sur le livre)..."
                      }
                      className="w-full bg-neutral-50 dark:bg-neutral-800/50 p-4 pr-14 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-xs font-medium focus:border-secondary focus:ring-2 focus:ring-orange-100 outline-none resize-none"
                    />
                    <button
                      onClick={handleGenerateAI}
                      disabled={isGenerating}
                      className={`absolute right-3 top-3 w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                        isGenerating ? 'bg-neutral-200 text-neutral-400' : 'bg-secondary text-white hover:bg-orange-600 shadow-sm'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        {isGenerating ? "progress_activity" : "send"}
                      </span>
                    </button>
                  </div>
                  
                  <button
                    onClick={() => setShowAutoConfirm(true)}
                    className="w-full bg-[#C84B31] hover:bg-[#B83E26] text-white font-bold text-xs py-3.5 rounded-2xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
                    <span>Génération Rapide Auto (Données du livre)</span>
                  </button>
                </div>

                {/* Auto Confirm Modal */}
                {showAutoConfirm && (
                  <div className="absolute inset-0 bg-white dark:bg-neutral-900/95 backdrop-blur-sm z-10 rounded-3xl p-6 flex flex-col items-center justify-center text-center border border-neutral-200 dark:border-neutral-800 animate-fadeIn">
                    <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center mb-4">
                      <span className="material-symbols-outlined text-secondary text-2xl">info</span>
                    </div>
                    <h3 className="font-heading font-extrabold text-lg text-neutral-900 dark:text-neutral-100 mb-2">Génération Automatique</h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mb-6">
                      L'image sera créée automatiquement en se basant sur le titre, le sous-titre et le synopsis de votre livre. Voulez-vous continuer ?
                    </p>
                    <div className="flex items-center gap-3 w-full">
                      <button onClick={() => setShowAutoConfirm(false)} className="flex-1 py-3 text-xs font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded-xl hover:bg-neutral-200 transition-colors">Annuler</button>
                      <button 
                        onClick={() => {
                          setShowAutoConfirm(false);
                          handleAutoGenerate();
                        }} 
                        className="flex-1 py-3 text-xs font-bold bg-secondary text-white rounded-xl hover:bg-orange-600 shadow-md transition-colors"
                      >
                        Valider
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mode: Upload */}
            {coverMode === "upload" && (
              <div className="bg-white dark:bg-neutral-900 p-6 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex-1 flex flex-col justify-center items-center min-h-[400px]">
                <div className="text-center w-full max-w-sm">
                  <div className="w-20 h-20 bg-blue-50 text-blue-500 rounded-full flex items-center justify-center mx-auto mb-4 border border-blue-100">
                    <span className="material-symbols-outlined text-3xl">cloud_upload</span>
                  </div>
                  <h2 className="font-heading font-extrabold text-lg text-neutral-900 dark:text-neutral-100 mb-2">Importer votre couverture</h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-8 leading-relaxed">
                    Importez votre propre image de couverture. L'image sera adaptée automatiquement au format du livre.
                  </p>
                  
                  <label className="cursor-pointer inline-flex items-center justify-center w-full bg-[#C84B31] hover:bg-[#B83E26] text-white font-bold text-xs py-4 rounded-xl transition-all shadow-sm gap-2">
                    <span className="material-symbols-outlined text-[18px]">image</span>
                    <span>Choisir une image depuis l'ordinateur</span>
                    <input 
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            setCoverImage(ev.target?.result as string);
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                  </label>
                  
                  {coverImage && (
                    <button 
                      onClick={() => setCoverImage(null)}
                      className="mt-6 text-xs font-bold text-red-500 hover:text-red-600 transition-colors underline underline-offset-4"
                    >
                      Supprimer l'image actuelle
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Mode: Styles & 3D Angles */}
            {coverMode === "styles" && (
              <div className="bg-white dark:bg-neutral-900 p-6 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex-1 overflow-y-auto space-y-8 min-h-[400px]">
                
                {/* 3D Angles */}
                <div className="space-y-4">
                  <h2 className="font-heading font-extrabold text-base text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <span className="material-symbols-outlined text-purple-500 text-lg">3d_rotation</span>
                    <span>Angles de Vue 3D</span>
                  </h2>
                  <div className="grid grid-cols-3 gap-3">
                    <button onClick={() => setPreviewAngle("face")} className={`py-4 rounded-xl border flex flex-col items-center justify-center gap-2 transition-all ${previewAngle === 'face' ? 'border-secondary bg-orange-50 text-secondary shadow-sm' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:bg-neutral-800/50 text-neutral-600 dark:text-neutral-400'}`}>
                      <span className="material-symbols-outlined">menu_book</span>
                      <span className="text-[10px] font-bold uppercase tracking-wider">Face</span>
                    </button>
                    <button onClick={() => setPreviewAngle("iso-left")} className={`py-4 rounded-xl border flex flex-col items-center justify-center gap-2 transition-all ${previewAngle === 'iso-left' ? 'border-secondary bg-orange-50 text-secondary shadow-sm' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:bg-neutral-800/50 text-neutral-600 dark:text-neutral-400'}`}>
                      <span className="material-symbols-outlined" style={{ transform: 'rotate(-15deg) skewY(-10deg)' }}>book_4</span>
                      <span className="text-[10px] font-bold uppercase tracking-wider">Iso Gauche</span>
                    </button>
                    <button onClick={() => setPreviewAngle("iso-right")} className={`py-4 rounded-xl border flex flex-col items-center justify-center gap-2 transition-all ${previewAngle === 'iso-right' ? 'border-secondary bg-orange-50 text-secondary shadow-sm' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:bg-neutral-800/50 text-neutral-600 dark:text-neutral-400'}`}>
                      <span className="material-symbols-outlined" style={{ transform: 'rotate(15deg) skewY(10deg)' }}>book_4</span>
                      <span className="text-[10px] font-bold uppercase tracking-wider">Iso Droit</span>
                    </button>
                  </div>
                </div>

                {/* Typography Form */}
                <div className="space-y-4 pt-6 border-t border-neutral-100 dark:border-neutral-800">
                  <div className="flex items-center justify-between">
                    <h2 className="font-heading font-extrabold text-base text-neutral-900 dark:text-neutral-100">Textes de la Couverture</h2>
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-neutral-600 dark:text-neutral-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showTypography}
                        onChange={(e) => setShowTypography(e.target.checked)}
                        className="rounded accent-secondary"
                      />
                      <span>Afficher</span>
                    </label>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <input type="text" placeholder="Badge (ex: GUIDE PRATIQUE, ÉDITION 2026)" value={badgeText} onChange={(e) => setBadgeText(e.target.value)} className="w-full px-3.5 py-2.5 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs font-semibold focus:border-secondary outline-none transition-colors" />
                    </div>
                    <div>
                      <input type="text" placeholder="Titre principal" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3.5 py-2.5 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs font-semibold focus:border-secondary outline-none transition-colors" />
                    </div>
                    <div>
                      <input type="text" placeholder="Sous-titre" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className="w-full px-3.5 py-2.5 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs font-medium focus:border-secondary outline-none transition-colors" />
                    </div>
                    <div>
                      <input type="text" placeholder="Nom d'Auteur" value={author} onChange={(e) => setAuthor(e.target.value)} className="w-full px-3.5 py-2.5 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs font-semibold focus:border-secondary outline-none transition-colors" />
                    </div>
                  </div>
                </div>

                {/* Gabarits Éditoriaux (gardent l'illustration IA active !) */}
                <div className="space-y-4 pt-6 border-t border-neutral-100 dark:border-neutral-800">
                  <h2 className="font-heading font-extrabold text-base text-neutral-900 dark:text-neutral-100 flex items-center justify-between">
                    <span>Gabarits Éditoriaux</span>
                    <span className="text-[10px] font-medium text-neutral-400">Conserve votre image IA</span>
                  </h2>
                  <div className="grid grid-cols-1 gap-2">
                    {COVER_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        onClick={() => selectTemplate(tpl.id)}
                        className={`flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          templateId === tpl.id
                            ? "border-secondary bg-orange-50/70 dark:bg-orange-950/30 text-neutral-900 dark:text-neutral-100 shadow-sm"
                            : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="text-xs font-bold">{tpl.name}</div>
                          <div className="text-[10px] text-neutral-400 truncate">{tpl.tagline}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="w-4 h-4 rounded-full border border-neutral-300" style={{ backgroundColor: tpl.bg }}></span>
                          <span className="w-4 h-4 rounded-full" style={{ backgroundColor: tpl.accent }}></span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

              </div>
            )}
          </div>

        </main>
      </div>

      {/* Download Choice Modal */}
      {downloadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm font-body animate-fadeIn">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl max-w-lg w-full shadow-2xl max-h-[90dvh] overflow-y-auto flex flex-col relative border border-neutral-100 dark:border-neutral-800">
            <button onClick={() => setDownloadModalOpen(false)} className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 rounded-full text-neutral-600 dark:text-neutral-400 transition-colors z-10">
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
            
            <div className="p-8 sm:p-10 text-center space-y-6">
              <div className="w-20 h-20 mx-auto bg-orange-100 rounded-3xl flex items-center justify-center -rotate-3 border border-orange-200 shadow-inner">
                <span className="material-symbols-outlined text-4xl text-secondary">file_download</span>
              </div>
              
              <div className="space-y-2">
                <h2 className="font-heading font-extrabold text-2xl text-neutral-900 dark:text-neutral-100">Que voulez-vous télécharger ?</h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto leading-relaxed">
                  Souhaitez-vous télécharger uniquement cette image de couverture ou bien exporter le livre complet avec sa mise en page ?
                </p>
              </div>

              <div className="pt-4 flex flex-col gap-3">
                <button 
                  onClick={() => {
                    handleDownloadHD();
                    setDownloadModalOpen(false);
                  }}
                  className="w-full bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-800 dark:text-neutral-200 font-bold text-sm py-4 rounded-xl transition-all flex items-center justify-center gap-3"
                >
                  <span className="material-symbols-outlined">image</span>
                  <span>Télécharger l'image seule (PNG)</span>
                </button>
                
                <button
                  onClick={handleDownloadBook}
                  className="w-full bg-secondary hover:bg-orange-600 text-white font-bold text-sm py-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-3"
                >
                  <span className="material-symbols-outlined">book</span>
                  <span>Télécharger le Livre Complet</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unapplied Cover Modal */}
      {unappliedCoverModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm font-body animate-fadeIn">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl max-w-xl w-full shadow-2xl flex flex-col relative border border-neutral-100 dark:border-neutral-800">
            <button onClick={() => setUnappliedCoverModalOpen(false)} className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 rounded-full text-neutral-600 dark:text-neutral-400 transition-colors z-10">
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
            
            <div className="p-8 sm:p-10 text-center space-y-6">
              <div className="w-20 h-20 mx-auto bg-orange-100 rounded-3xl flex items-center justify-center rotate-3 border border-orange-200 shadow-inner">
                <span className="material-symbols-outlined text-4xl text-secondary">warning</span>
              </div>
              
              <div className="space-y-2">
                <h2 className="font-heading font-extrabold text-2xl text-neutral-900 dark:text-neutral-100">Couverture non appliquée</h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto leading-relaxed">
                  Vous n'avez pas encore appliqué cette couverture à votre livre. Voulez-vous l'appliquer maintenant avant le téléchargement ?
                </p>
                <p className="text-xs text-neutral-400 italic mt-1">(Sinon le livre sera exporté sans cette couverture.)</p>
              </div>

              <div className="pt-4 flex flex-col gap-3 max-w-sm mx-auto">
                <button 
                  onClick={async () => {
                    const url = await handleApplyToBook({ silent: true });
                    if (url) {
                      setUnappliedCoverModalOpen(false);
                      setExportOpen(true);
                    }
                  }}
                  className="w-full bg-secondary hover:bg-orange-600 text-white font-bold text-sm py-3.5 rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-lg">check_circle</span>
                  <span>Appliquer la couverture</span>
                </button>
                
                <button
                  onClick={() => {
                    setUnappliedCoverModalOpen(false);
                    setExportOpen(true);
                  }}
                  className="w-full bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-300 font-bold text-sm py-3.5 rounded-xl transition-all"
                >
                  Passer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Popup de choix du format (EPUB / PDF / DOCX…), ouvert directement à
          l'étape d'export. Les chapitres et la couverture sont récupérés en base. */}
      <ExportBookModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        initialStep={3}
        project={{ id: projectId, title, subtitle, cover_url: appliedCoverUrl }}
      />

      {/* Toast de succès avec charte Iris au milieu de l'écran */}
      {successMessageOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-2xl rounded-3xl p-8 flex flex-col items-center gap-4 animate-in fade-in zoom-in-95 duration-300 pointer-events-auto min-w-[300px]">
            <div className="w-16 h-16 rounded-full bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center shrink-0 mb-2">
              <IrisMark className="h-8 w-auto text-secondary rotate-6" />
            </div>
            <div className="text-center">
              <h4 className="font-heading font-extrabold text-xl text-neutral-900 dark:text-neutral-100 mb-2">C'est fait !</h4>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium">Couverture appliquée au livre avec succès.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
