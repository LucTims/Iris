"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import AppLayout from "@/components/AppLayout";
import BestsellerTemplatesGallery from "@/components/BestsellerTemplatesGallery";
import { BOOK_MODELS } from "@/lib/book/generationPresets";
import type { BestsellerTemplate } from "@/lib/book/bestsellerTemplates";

const MODEL_STORAGE_KEY = "iris_book_gen_model";

export default function TemplatesPage() {
  const router = useRouter();
  const [launchingSlug, setLaunchingSlug] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const getPreferredModel = () => {
    if (typeof window === "undefined") return BOOK_MODELS[0].id;
    try {
      const saved = localStorage.getItem(MODEL_STORAGE_KEY);
      return saved && BOOK_MODELS.some((m) => m.id === saved) ? saved : BOOK_MODELS[0].id;
    } catch {
      return BOOK_MODELS[0].id;
    }
  };

  const handleQuickLaunch = async (tpl: BestsellerTemplate) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLaunchingSlug(tpl.slug);
    let created = false;

    try {
      const selectedModel = getPreferredModel();
      const chaptersHint = tpl.sampleChapters.length
        ? `\n\nPlan indicatif souhaité :\n${tpl.sampleChapters.map((c, i) => `${i + 1}. ${c}`).join("\n")}`
        : "";
      const submitted = {
        title: tpl.title,
        subtitle: tpl.subtitle,
        category: tpl.category,
        audience: tpl.audience,
        synopsis: tpl.synopsis,
        tone: tpl.tone,
        characters: "",
        length: tpl.length,
        instructions: `${tpl.instructions}${chaptersHint}`,
        includeToc: true,
        blueprintId: tpl.blueprintId,
        workType: tpl.workType,
      };

      try {
        localStorage.setItem(
          "iris_current_project",
          JSON.stringify({
            ...submitted,
            model: selectedModel,
            createdAt: new Date().toISOString(),
          })
        );
      } catch {
        /* ignore */
      }

      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...submitted,
          model: selectedModel,
        }),
      });

      if (!res.ok) {
        alert("Erreur lors de la création du projet. Veuillez vérifier votre connexion et réessayer.");
        return;
      }

      const data = await res.json();
      if (data.project?.id) {
        try {
          localStorage.setItem("iris_current_project_id", data.project.id);
          localStorage.setItem(`iris_project_model_${data.project.id}`, selectedModel);
        } catch {
          /* ignore */
        }

        if (typeof window !== "undefined" && (window as unknown as { fbq?: (...args: unknown[]) => void }).fbq) {
          (window as unknown as { fbq: (...args: unknown[]) => void }).fbq("trackCustom", "ProjectCreated", {
            projectId: data.project.id,
            workType: tpl.workType,
          });
        }

        created = true;
        router.push(`/redaction?projectId=${data.project.id}&new=true`);
      }
    } catch (err) {
      console.error("[TemplatesPage] Erreur création rapide:", err);
      alert("Erreur lors de la création du projet. Veuillez vérifier votre connexion et réessayer.");
    } finally {
      if (!created) {
        submittingRef.current = false;
        setLaunchingSlug(null);
      }
    }
  };

  const handleCustomize = (tpl: BestsellerTemplate) => {
    router.push(`/projects/new?template=${tpl.slug}`);
  };

  return (
    <AppLayout>
      <main className="p-4 sm:p-6 md:p-10 max-w-6xl mx-auto w-full">
        <BestsellerTemplatesGallery
          launchingSlug={launchingSlug}
          onQuickLaunch={handleQuickLaunch}
          onCustomize={handleCustomize}
          onSwitchToChat={() => router.push("/projects/new?mode=chat")}
        />
      </main>
    </AppLayout>
  );
}
