import { streamText } from "ai";
import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";
import { checkMonthlyQuota } from "@/lib/ai/quota";
import { checkMinimumBalance, deductChapterCost } from "@/lib/ai/cost-engine";
import { streamTextWithFallback } from "@/lib/ai/model-fallback";
import { canonicalModelId, estimatePagesCoins, maxChargeForQuote, pagesFromText } from "@/lib/ai/pricing";
import {
  getAiModel,
  fetchSearchContext,
} from "@/lib/ai/search-context";
import { factualityRules } from "@/lib/ai/factuality";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Accès non autorisé. Veuillez vous connecter." },
        { status: 401 }
      );
    }

    const rateLimit = await checkRateLimit(`rewrite_${user.id}`, 10, 60 * 1000);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "Trop de requêtes. Veuillez patienter quelques instants." },
        { status: 429 }
      );
    }

    const { content, instructions, projectContext, model, useWebSearch = true } = await req.json();

    if (!content) {
      return NextResponse.json({ error: "Le contenu est requis pour une réécriture." }, { status: 400 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, plan")
      .eq("id", user.id)
      .single();

    const userPlan = profile?.plan || "free";
    const userRole = profile?.role || "user";

    let selectedModelName = canonicalModelId(model);
    if (selectedModelName === "gemini-2.5-pro" && userPlan === "free" && userRole !== "admin") {
      selectedModelName = "gemini-3.6-flash";
    }

    // Option A : devis = longueur du texte à réécrire ; on exige le montant
    // maximal facturable (devis + 25 %) avant de lancer l'IA.
    const quotedCoins = estimatePagesCoins(pagesFromText(content), selectedModelName);
    if (!(await checkMinimumBalance(user.id, maxChargeForQuote(quotedCoins)))) {
      return NextResponse.json(
        { error: "Fonds insuffisants (pièces) pour réécrire ce texte." },
        { status: 402 }
      );
    }

    const quota = await checkMonthlyQuota(supabase, user.id, userPlan, userRole);
    if (!quota.allowed) {
      return NextResponse.json(
        { error: `Quota mensuel d'IA atteint (${quota.limit} générations). Passez à un plan supérieur pour continuer.` },
        { status: 429 }
      );
    }

    try {
      await supabase.from("ai_usage").insert({
        user_id: user.id,
        action: "rewrite_chapter",
        model: selectedModelName
      });
    } catch (trackErr) {
      console.warn("Usage tracking error:", trackErr);
    }

    const searchQuery = projectContext
      ? `${projectContext.title} ${instructions || ""}`
      : instructions || "";
    const searchContext = await fetchSearchContext(
      selectedModelName,
      useWebSearch,
      searchQuery
    );

    let projectInfo = "";
    if (projectContext) {
      projectInfo = `
Informations du livre (pour contexte) :
Titre : ${projectContext.title}
Audience : ${projectContext.audience || "Non spécifié"}
Ton : ${projectContext.tone || "Non spécifié"}
`;
    }

    const prompt = `${projectInfo}
Voici le contenu actuel :
--------------------------------------------------
${content}
--------------------------------------------------

INSTRUCTIONS DE RÉÉCRITURE DEMANDÉES PAR L'AUTEUR :
${instructions || "Améliore ce texte pour le rendre plus professionnel, fluide et captivant, tout en corrigeant les éventuelles fautes."}

Ta mission :
Réécris TOUT le contenu ci-dessus en appliquant strictement les instructions de réécriture demandées par l'auteur. 
Si le texte contient des titres, conserve-les (ou améliore-les).`;

    const systemPrompt = `Tu es un ghostwriter expert et éditeur de livres professionnels.
IMPORTANT:
- Tu dois répondre UNIQUEMENT avec le contenu réécrit formaté en HTML valide (<h1>, <h2>, <h3>, <p>, <ul>, <li>, <strong>, <em>, <blockquote>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <div class="callout callout-TYPE">, <div class="key-figure">, <div class="pull-quote">, <p class="drop-cap">, <div class="section-divider section-divider-STYLE">).
- N'utilise JAMAIS de Markdown (pas de **, pas de #, pas de \`\`\`).
- NE FAIS AUCUNE SALUTATION (ne dis pas "Bonjour", ni "Voici le contenu", ni "Absolument").
- Quand le contenu contient des données comparatives, des listes de critères chiffrés ou des informations tabulaires, présente-les dans un tableau HTML bien structuré.
- Ne rajoute aucun commentaire personnel à la fin, donne-moi juste le code HTML pur de la nouvelle version du texte.
${searchContext}
${factualityRules(searchContext)}`;

    const streamed = await streamTextWithFallback({
      preferred: selectedModelName,
      start: async (modelId) =>
        streamText({
          model: getAiModel(modelId),
          system: systemPrompt,
          prompt,
          onError({ error }) {
            console.error(`[rewrite-chapter] Erreur pendant le stream IA (${modelId}):`, error);
          },
          async onFinish({ usage, text }) {
            if (!text) return;
            await deductChapterCost(
              user.id,
              modelId,
              usage,
              "Réécriture d'un chapitre",
              { projectId: projectContext?.id || null, outputText: text, quotedCoins }
            );
          },
        }),
    });

    // Débit dans onFinish : on lit le flux côté serveur jusqu'au bout, même si
    // le client coupe la connexion avant la fin (sinon réécriture gratuite).
    after(streamed.done);

    return new Response(streamed.textStream.pipeThrough(new TextEncoderStream()), {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch (error) {
    console.error("Erreur lors de la réécriture:", error);
    return NextResponse.json(
      { error: "Une erreur est survenue lors de la communication avec l'IA." },
      { status: 500 }
    );
  }
}
