import { streamText, generateObject } from "ai";
import { NextResponse, after } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";
import { checkMonthlyQuota } from "@/lib/ai/quota";
import { deductGenerationCost, formatCoins, getWalletBalance } from "@/lib/ai/cost-engine";
import { fallbackChain, streamTextWithFallback } from "@/lib/ai/model-fallback";
import { canonicalModelId, estimateCallCoins, estimateTokensFromText, MIN_AI_CALL_COINS } from "@/lib/ai/pricing";
import {
  detectIntent,
  resolveTargetChapter,
  ChapterItem,
  ExtendedChatApiRequest
} from "@/lib/ai/intent-detector";
import {
  getAiModel,
  fetchSearchContext,
} from "@/lib/ai/search-context";
import { factualityRules } from "@/lib/ai/factuality";
import { applySurgicalPatch, cleanHtmlFragment, type SurgicalOperation } from "@/lib/ai/surgicalPatch";

export const maxDuration = 60;

/** Historique envoyé au modèle : borné pour que le coût d'entrée reste prévisible. */
const MAX_HISTORY_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 8000;
/** Sortie maximale d'une réponse conversationnelle. */
const CHAT_MAX_OUTPUT_TOKENS = 4000;
/**
 * Longueur de réponse retenue pour la vérification de solde : une réponse
 * typique, pas le pire cas (qui bloquerait l'assistant pour un solde
 * modeste). L'éventuel dépassement est prélevé sur le solde restant.
 */
const CHAT_EXPECTED_OUTPUT_TOKENS = 1500;

/**
 * Solde insuffisant : on dit COMBIEN il faut et combien l'auteur a. Un simple
 * « Fonds insuffisants » avec 296 pièces en poche était incompréhensible
 * (une réécriture de chapitre long peut en demander bien plus).
 */
const insufficientFunds = (required: number, balance: number, tip?: string) =>
  NextResponse.json(
    {
      error:
        `Cette demande peut coûter jusqu'à ${formatCoins(required)} pièces et votre solde est de ${formatCoins(balance)} pièces.` +
        (tip ? ` ${tip}` : " Rechargez des pièces pour continuer à utiliser l'assistant."),
      required,
      balance,
    },
    { status: 402 }
  );

/** Conseil affiché quand une MODIFICATION de chapitre dépasse le solde. */
const MODIFY_TIP =
  "Astuce : la modification réécrit tout le chapitre. Pour une modification ciblée, sélectionnez le passage concerné dans l'éditeur et utilisez les actions d'Iris sur la sélection ; si tout le livre est d'un seul tenant, « Découper en chapitres » (menu des chapitres) limite la réécriture au chapitre visé. Sinon, rechargez des pièces.";

/**
 * Le modèle choisi ne répond pas et le modèle de secours coûterait plus que le
 * solde. Avant, l'auteur lisait « Iris n'arrive pas à joindre ses modèles »
 * alors qu'un secours répondait — il était seulement trop cher pour son solde.
 */
const backupTooExpensive = (required: number, balance: number) =>
  NextResponse.json(
    {
      error:
        `Le modèle d'IA habituel ne répond pas pour le moment. Le modèle de secours coûterait jusqu'à ${formatCoins(required)} pièces pour cette demande et votre solde est de ${formatCoins(balance)} pièces. ` +
        "Réessayez dans quelques minutes, ou rechargez des pièces pour passer par le modèle de secours.",
      required,
      balance,
    },
    { status: 402 }
  );

/** Aucun fournisseur d'IA n'a répondu (crédit épuisé, panne…). */
const aiUnavailable = () =>
  NextResponse.json(
    { error: "Iris n'arrive pas à joindre ses modèles d'IA pour le moment. Réessayez dans quelques minutes." },
    { status: 503 }
  );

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

    // Rate Limiting anti-abus (10 requêtes / minute / utilisateur)
    const rateLimit = await checkRateLimit(`chat_${user.id}`, 10, 60 * 1000);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "Trop de requêtes. Veuillez patienter quelques instants." },
        { status: 429 }
      );
    }

    const body: ExtendedChatApiRequest = await req.json();
    const {
      messages: rawMessages = [],
      context,
      chapters: bodyChapters,
      activeChapterIndex,
      model: chosenModel,
      projectId: bodyProjectId,
      useWebSearch = true,
    } = body;

    if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
      return NextResponse.json(
        { error: "La liste des messages est requise." },
        { status: 400 }
      );
    }

    // Historique borné (nombre ET taille) : un client ne peut plus envoyer un
    // historique géant pour faire exploser le coût d'un seul message.
    const messages = rawMessages.slice(-MAX_HISTORY_MESSAGES).map((msg: any) => ({
      ...msg,
      text: typeof msg?.text === "string" ? msg.text.slice(0, MAX_MESSAGE_CHARS) : msg?.text,
      content: typeof msg?.content === "string" ? msg.content.slice(0, MAX_MESSAGE_CHARS) : msg?.content,
    }));

    // Extract last user prompt (needed early for intent detection & search decision)
    const userMessages = messages.filter(
      (msg: any) => msg.sender === "user" || msg.role === "user"
    );
    const lastUserMessage = userMessages.length > 0
      ? (userMessages[userMessages.length - 1].text || userMessages[userMessages.length - 1].content || "")
      : "";

    // Documents de référence analysés par l'IA (importés au chat) : on injecte
    // leur analyse dans le prompt pour que l'IA écrive un meilleur livre.
    const referenceDocuments = Array.isArray((context as any)?.referenceDocuments)
      ? (context as any).referenceDocuments
      : [];
    const referenceBlock =
      referenceDocuments.length > 0
        ? `\n--- DOCUMENTS DE RÉFÉRENCE FOURNIS PAR L'AUTEUR (analysés) ---\n${referenceDocuments
            .map(
              (d: any, i: number) =>
                `Document ${i + 1}${d?.name ? ` (${d.name})` : ""}${
                  d?.purpose ? ` — objectif : ${d.purpose}` : ""
                } :\n${(d?.analysis || "").toString().slice(0, 6000)}`
            )
            .join("\n\n")}\n--- FIN DES DOCUMENTS DE RÉFÉRENCE ---\nAppuie-toi sur ces documents pour répondre et écrire, sans recopier de longs extraits mot pour mot.\n`
        : "";

    const projectId = bodyProjectId || context?.projectId;

    // ⚡ OPTIMISATION : Paralléliser TOUTES les requêtes Supabase indépendantes
    // Au lieu de ~5 requêtes séquentielles (3-5s), on les lance en parallèle (~0.5-1s)
    const [profileResult, quotaResult, balance, chaptersResult] = await Promise.all([
      // 1. Fetch user profile & plan
      supabase.from("profiles").select("role, plan").eq("id", user.id).single(),
      // 2. Quota check (needs supabase + userId, indépendant du profil à ce stade)
      supabase
        .from("ai_usage")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id)
        .gte("created_at", (() => { const d = new Date(); d.setUTCDate(1); d.setUTCHours(0,0,0,0); return d.toISOString(); })()),
      // 3. Solde (null si la lecture échoue : on le dit, plutôt que « fonds insuffisants »)
      getWalletBalance(user.id, supabase),
      // 4. Chapters fetch (si pas fournis dans le body)
      (Array.isArray(bodyChapters) && bodyChapters.length > 0) || !projectId
        ? Promise.resolve({ data: null })
        : supabase.from("chapters").select("id, title, content, number").eq("project_id", projectId).order("number", { ascending: true }),
    ]);

    const profile = profileResult.data;
    const userPlan = profile?.plan || "free";
    const userRole = profile?.role || "user";

    // Server Whitelist: Force gemini-3.6-flash for free users attempting gemini-2.5-pro
    // Modèle canonique = modèle réellement appelé ET facturé.
    let selectedModelName = canonicalModelId(chosenModel);
    if (selectedModelName === "gemini-2.5-pro" && userPlan === "free" && userRole !== "admin") {
      selectedModelName = "gemini-3.6-flash";
    }

    // Quota enforcement (inline, using the parallel result)
    if (userRole !== "admin") {
      const PLAN_MONTHLY_LIMITS: Record<string, number> = { free: 50, standard: 300, pro: 1000, studio: 5000 };
      const limit = PLAN_MONTHLY_LIMITS[userPlan] ?? PLAN_MONTHLY_LIMITS.free;
      const used = quotaResult.count || 0;
      if (used >= limit) {
        return NextResponse.json(
          { error: `Quota mensuel d'IA atteint (${limit} générations). Passez à un plan supérieur pour continuer.` },
          { status: 429 }
        );
      }
    }

    // Balance check
    if (balance === null) {
      return NextResponse.json(
        { error: "Impossible de vérifier votre solde pour le moment. Réessayez dans un instant." },
        { status: 503 }
      );
    }
    if (balance < MIN_AI_CALL_COINS) return insufficientFunds(MIN_AI_CALL_COINS, balance);

    // Detect Intent (with conversation history for confirmations like "oui va y", "tu peux le faire sur le livre ?")
    const intent = detectIntent(lastUserMessage, messages);

    // Resolve available chapters for all branches
    let availableChapters: ChapterItem[] = Array.isArray(bodyChapters) && bodyChapters.length > 0
      ? bodyChapters
      : (Array.isArray(context?.chapters) ? context.chapters : []);

    if (availableChapters.length === 0 && chaptersResult.data && chaptersResult.data.length > 0) {
      availableChapters = chaptersResult.data.map((c: any, idx: number) => ({
        id: c.id,
        title: c.title,
        content: c.content,
        number: c.number || idx + 1,
        index: idx
      }));
    }

    // ⚡ OPTIMISATION : Réduire le snippet de 1000 → 400 caractères pour accélérer le traitement
    const chaptersOverview = availableChapters.map((c, i) => {
      const num = c.number || i + 1;
      const title = c.title || `Chapitre ${num}`;
      
      // Extract headings (H1, H2, H3)
      const headingsMatches = (c.content || "").match(/<h[1-3][^>]*>(.*?)<\/h[1-3]>/gi) || [];
      const extractedHeadings = headingsMatches.map(h => h.replace(/<[^>]*>/g, '').trim()).filter(Boolean);

      const plainText = c.content ? c.content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : "Chapitre vide";
      const snippet = plainText.length > 400 ? plainText.substring(0, 400) + "..." : plainText;

      let sectionInfo = "";
      if (extractedHeadings.length > 0) {
        sectionInfo = `\n  Parties et sous-titres découverts dans le texte :\n   - ` + extractedHeadings.join('\n   - ');
      }

      return `[Chapitre ${num} : "${title}"]${sectionInfo}\n  Contenu du texte : ${snippet}`;
    }).join('\n\n');

    // Track usage in Supabase ai_usage table (fire-and-forget, don't await)
    // Le builder Supabase est un « thenable », pas une vraie Promise : chaîner
    // `.catch()` dessus n'est pas garanti. On utilise la forme à deux
    // arguments de `then`, supportée par tout PromiseLike, pour que l'échec du
    // traçage reste silencieux au lieu de produire un rejet non capturé.
    supabase.from("ai_usage").insert({
      user_id: user.id,
      project_id: projectId || null,
      action: intent === "MODIFY_CHAPTER" ? "chat_modify_chapter" : "chat_assistant",
      model: selectedModelName
    }).then(
      () => {},
      (trackErr: unknown) => console.warn("Usage tracking error:", trackErr)
    );

    // Branch A: MODIFY_CHAPTER
    if (intent === "MODIFY_CHAPTER") {
      const resolved = resolveTargetChapter({
        userPrompt: lastUserMessage,
        chapters: availableChapters,
        activeChapterIndex,
        currentChapterContent: context?.currentChapterContent,
        fallbackSynopsis: context?.synopsis
      });

      // Build conversation history summary from recent user and AI messages (up to 8 messages)
      const recentHistory = messages && messages.length > 1
        ? messages.slice(-9, -1).map((m: any) => {
            const sender = (m.sender === "user" || m.role === "user") ? "Auteur" : "Iris IA";
            const text = m.text || m.content || "";
            return `${sender} : ${text}`;
          }).filter((line: string) => line.trim().length > 0).join('\n')
        : "";

      const historyFormatted = recentHistory ? `\nHistorique récent de la discussion :\n${recentHistory}\n` : "";

      const existingContent = resolved.targetContent || "";
      const hasExistingContent = existingContent.replace(/<[^>]*>/g, " ").trim().length > 160;
      const wantsFullRewrite = /\b(r[ée][ée]cris?\s+(tout|entier|compl[èe]tement|le\s+chapitre)|refais\s+tout|recommence\s+tout|transforme\s+tout)\b/i.test(
        lastUserMessage
      );
      const preferSurgical = hasExistingContent && !wantsFullRewrite;

      // Extrait tous les titres H1/H2/H3 exacts du document pour que le modèle
      // retrouve instantanément le titre exact à citer dans targetQuote (même dans un livre long).
      const exactHeadings = Array.from(
        existingContent.matchAll(/<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi),
        (m) => `<${m[1].toLowerCase()}>${m[2].replace(/<[^>]*>/g, "").trim()}</${m[1].toLowerCase()}>`
      );
      const headingsBlock =
        exactHeadings.length > 0
          ? `\nTitres exacts présents dans ce document (utilise-les MOT POUR MOT dans 'targetQuote' si l'auteur modifie un titre) :\n${exactHeadings.map((h) => `- ${h}`).join("\n")}\n`
          : "";

      const editPrompt = `Tu es un assistant de rédaction de livre intelligent appelé Iris IA (mode éditeur chirurgical en direct, comme Claude).
L'auteur te demande de modifier un chapitre ou un titre de son manuscrit.

Livre concerné :
Titre : ${context?.title || "Sans titre"}
Synopsis global : ${context?.synopsis || "Non spécifié"}
Ton / Style demandé : ${context?.tone || "Professionnel"}

Chapitre ciblé : ${resolved.targetTitle} (Index : ${resolved.targetIndex})
${headingsBlock}
Contenu actuel du chapitre :
"""
${existingContent.slice(0, 32000) || "Chapitre vide."}
"""
${referenceBlock}${historyFormatted}
Demande actuelle de l'auteur :
"${lastUserMessage}"

Consignes de génération :
1. CHOIX DE L'OPÉRATION (très important pour préserver le texte et rester rapide) :
   - Utilise "replace_passage" si l'auteur veut modifier, renommer un titre (ex: <h1>Chapitre 1 : ...</h1>), reformuler, raccourcir, enrichir ou corriger un passage précis. Mets dans 'targetQuote' le texte EXACT du passage ou du titre actuel à remplacer (sans inventer de mots), et dans 'newHtml' UNIQUEMENT le nouveau HTML de remplacement (ex: <h1>Chapitre 1 : Lèves-toi et fonce</h1>).
   - Si l'auteur change le titre du chapitre principal (et que ce document correspond à un chapitre isolé), renseigne AUSSI 'newChapterTitle' avec le nouveau titre propre (sans balise HTML).
   - Utilise "insert_after" si l'auteur veut AJOUTER un exemple, un paragraphe, un encadré (<div class="callout callout-tip">…</div>), une checklist (<ul>…</ul>) ou un tableau après un passage précis. Mets dans 'targetQuote' les 8 à 20 derniers mots du passage existant juste avant l'endroit d'insertion, et dans 'newHtml' UNIQUEMENT le nouveau bloc HTML à insérer.
   - Utilise "append_section" si l'auteur veut ajouter une nouvelle section, un exercice, une conclusion ou un exemple à la fin du chapitre. Laisse 'targetQuote' vide et mets dans 'newHtml' le bloc HTML à ajouter.
   - Utilise "full_rewrite" UNIQUEMENT si le chapitre est vide ou si l'auteur demande explicitement de réécrire/restructurer tout le chapitre (dans ce cas, commence par <h1>${resolved.targetTitle}</h1> et renvoie le chapitre entier).
2. Regarde aussi l'historique récent de la discussion : si l'auteur dit « non tu n'as pas modifié » ou « fais-le », applique maintenant la modification demandée dans le message précédent.
3. TON ENVIRONNEMENT EST CONNECTÉ À L'ÉDITEUR EN DIRECT : tes modifications s'appliquent en temps réel dans l'éditeur. Ne dis JAMAIS à l'auteur de copier/coller.
4. Utilise des balises HTML sémantiques valides (<p>, <h1>, <h2>, <h3>, <strong>, <em>, <ul>, <li>, <blockquote>, <table>, <div class="callout callout-tip">). Jamais de <html>, <body>, <head> ni de blocs Markdown \`\`\`html.
5. Rédige un résumé court des changements (1 phrase) dans 'summary' et un message chaleureux dans 'chatSummary'.`;

      // En mode chirurgical, la sortie ne contient QUE le passage modifié/ajouté
      // (beaucoup plus rapide et 5× moins cher en pièces qu'une réécriture totale).
      const modifyMaxOutput = preferSurgical
        ? 3000
        : Math.min(
            16000,
            Math.max(2000, Math.ceil(estimateTokensFromText(existingContent) * 1.6) + 1500)
          );
      const modifyRequired = estimateCallCoins(selectedModelName, editPrompt, modifyMaxOutput);
      if (balance < modifyRequired) {
        return insufficientFunds(modifyRequired, balance, MODIFY_TIP);
      }

      const runModify = (modelId: string) =>
        generateObject({
          model: getAiModel(modelId),
          maxOutputTokens: modifyMaxOutput,
          schema: z.object({
            chatSummary: z.string().describe("Message conversationnel explicatif pour l'auteur dans le chat"),
            summary: z.string().describe("Résumé synthétique court des modifications effectuées (1 à 2 phrases)"),
            operation: z
              .enum(["replace_passage", "insert_after", "append_section", "full_rewrite"])
              .describe("Type d'édition à appliquer sur le chapitre"),
            targetQuote: z
              .string()
              .optional()
              .describe("Citation exacte dans le chapitre actuel (requise pour replace_passage et insert_after)"),
            newHtml: z
              .string()
              .describe("Le bloc HTML de remplacement/insertion (ou le chapitre complet si full_rewrite)"),
            newChapterTitle: z
              .string()
              .optional()
              .describe("Nouveau titre du chapitre (sans balise HTML) uniquement si l'auteur a renommé le chapitre"),
          }),
          prompt: editPrompt
        });

      // Repli de fournisseur : une panne (crédit Gemini épuisé…) ne doit pas
      // rendre l'assistant inutilisable alors qu'un autre fournisseur répond.
      // Un modèle de secours n'est essayé que si le solde couvre SON coût.
      let modificationResult: Awaited<ReturnType<typeof runModify>> | null = null;
      let modifyModel = selectedModelName;
      const modifyErrors: string[] = [];
      const modifySkipped: number[] = [];
      for (const modelId of fallbackChain(selectedModelName)) {
        const required = estimateCallCoins(modelId, editPrompt, modifyMaxOutput);
        if (modelId !== selectedModelName && balance < required) {
          modifyErrors.push(`${modelId}: solde insuffisant pour ce modèle`);
          modifySkipped.push(required);
          continue;
        }
        try {
          modificationResult = await runModify(modelId);
          modifyModel = modelId;
          break;
        } catch (err) {
          modifyErrors.push(`${modelId}: ${err instanceof Error ? err.message : String(err)}`);
          console.warn(`[chat] modification : ${modelId} a échoué, essai du fournisseur suivant`);
        }
      }
      if (!modificationResult) {
        console.error("[chat] modification impossible, tous les fournisseurs ont échoué :", modifyErrors.join(" | "));
        return modifySkipped.length > 0 ? backupTooExpensive(Math.min(...modifySkipped), balance) : aiUnavailable();
      }

      const obj = modificationResult.object;
      const rawFragment = cleanHtmlFragment(obj.newHtml || "");
      const op: SurgicalOperation = obj.operation || "full_rewrite";

      // Application du patch chirurgical (sans jamais détruire le reste du chapitre)
      let patchRes = applySurgicalPatch(existingContent, {
        operation: op,
        targetQuote: obj.targetQuote,
        newHtml: rawFragment,
      });

      // Filet de sécurité : si replace_passage n'a pas trouvé la citation exacte,
      // on insère proprement en fin de chapitre plutôt que de perdre le travail IA.
      if (!patchRes.applied && rawFragment) {
        patchRes = applySurgicalPatch(existingContent, {
          operation: "append_section",
          newHtml: rawFragment,
        });
      }

      await deductGenerationCost(
        user.id,
        modifyModel,
        modificationResult.usage,
        "Assistant IA — modification chirurgicale",
        {
          projectId: bodyProjectId || (context as any)?.projectId || null,
          outputText: rawFragment,
        }
      );

      const chapterModificationPayload = {
        chapterIndex: resolved.targetIndex,
        ...(resolved.targetChapter?.id !== undefined && { chapterId: resolved.targetChapter.id }),
        chapterTitle: obj.newChapterTitle?.trim() || resolved.targetTitle,
        ...(obj.newChapterTitle?.trim() ? { newChapterTitle: obj.newChapterTitle.trim() } : {}),
        newContent: patchRes.updatedHtml,
        summary: obj.summary,
        operation: patchRes.operation,
        beforeHtml: patchRes.beforeHtml,
        afterHtml: patchRes.afterHtml,
      };

      return NextResponse.json({
        intent: "MODIFY_CHAPTER",
        chatSummary: obj.chatSummary,
        message: obj.chatSummary,
        text: obj.chatSummary,
        chapterModification: chapterModificationPayload
      });
    }

    // Branch B: CHAT_ONLY
    // ⚡ OPTIMISATION : Skip la recherche web pour les messages courts/conversationnels
    const SKIP_SEARCH_PATTERNS = /^(hello|hi|hey|bonjour|salut|coucou|merci|ok|oui|non|yo|d'accord|va-?y|super|cool|parfait|genial|génial|bonsoir|bien|top|nickel|exactement|c'est bon|go|lance|fais-?le)/i;
    const shouldSearch = useWebSearch
      && lastUserMessage.trim().length > 15
      && !SKIP_SEARCH_PATTERNS.test(lastUserMessage.trim());

    const searchContext = shouldSearch
      ? await fetchSearchContext(selectedModelName, true, lastUserMessage, (usage, text) =>
          deductGenerationCost(user.id, "gemini-3.6-flash", usage, "Assistant IA — recherche web", {
            projectId: projectId || null,
            outputText: text,
            inputText: lastUserMessage,
          })
        )
      : "";

    const systemPrompt = `Tu es Iris IA : à la fois un assistant de recherche/connaissance complet ET le co-auteur du livre de l'auteur. Tu es cultivé, curieux et compétent sur TOUS les sujets (histoire, économie, sciences, marchés financiers, actualité, etc.), exactement comme un grand modèle de langage généraliste.

RÈGLE ABSOLUE — NE JAMAIS REFUSER :
Tu ne refuses JAMAIS de répondre à une question sous prétexte qu'elle "sort du cadre du livre" ou "ne fait pas partie du manuscrit". C'est formellement interdit. Une question sur la Première Guerre mondiale, la BRVM, un cours de bourse, une date historique, une définition, etc. DOIT recevoir une vraie réponse factuelle. Ne dis JAMAIS des phrases comme "mon rôle est de vous accompagner uniquement sur votre livre" ou "je n'ai pas accès à ces informations" : tu réponds directement, avec précision.

CAPACITÉS :
- Tu réponds aux questions de culture générale et de recherche factuelle (dates, chiffres, événements, marchés, personnalités...) comme le ferait un assistant expert.
- Quand la recherche web (Google Search) est disponible, utilise-la pour donner des données récentes et vérifiées, et cite tes sources.
- Tu es AUSSI le co-auteur du livre : tu as un ACCÈS TOTAL au manuscrit et à tous les chapitres ci-dessous, et tu peux aider à écrire, structurer et améliorer le livre.
- TU PEUX MODIFIER LE TEXTE DIRECTEMENT DANS L'ÉDITEUR. Quand l'auteur te demande de modifier, réécrire, enrichir, corriger ou compléter un chapitre précis (ex : « modifie le chapitre 3 pour ajouter les chiffres de la BRVM », « réécris le chapitre 2 sur un ton plus dynamique »), tes changements sont appliqués AUTOMATIQUEMENT dans son éditeur — il n'a rien à copier/coller. Donc si l'auteur demande « peux-tu écrire directement dans l'éditeur ? » ou « peux-tu modifier mes chapitres ? », réponds OUI clairement et avec enthousiasme, et explique qu'il lui suffit de préciser QUEL chapitre et CE QU'IL VEUT changer (ex : « Dis-moi simplement : modifie le chapitre 3 pour ajouter... »). Ne dis JAMAIS que tu es "juste un modèle de langage qui ne peut pas modifier de fichiers" : dans Iris, tu le peux.

Contexte du projet de l'auteur :
Titre du livre : ${context?.title || "Non défini"}
Synopsis : ${context?.synopsis || "Non défini"}
Ton : ${context?.tone || "Professionnel"}
Chapitre actuellement affiché à l'écran : ${activeChapterIndex !== undefined ? `Chapitre ${activeChapterIndex + 1}` : "Non spécifié"}

--- SOMMAIRE ET CONTENU DES CHAPITRES DU LIVRE ---
${chaptersOverview || "Aucun chapitre rédigé pour le moment."}
--- FIN DU MANUSCRIT ---
${referenceBlock}${searchContext}
${factualityRules(searchContext)}

Consignes de style :
1. Si l'auteur pose une question factuelle ou de culture générale, réponds-y directement et complètement AVANT toute autre considération. Ne la relie au livre que si c'est pertinent.
2. Tu as un accès total à TOUS les chapitres ci-dessus. Si l'auteur demande "Que contient le chapitre 7 ?", confirme immédiatement et réponds avec les données des chapitres.
3. NE RECOPIE JAMAIS les balises techniques comme "--- [Chapitre 1...]" ni les extraits bruts du système dans tes réponses.
4. RÈGLE CRITIQUE D'HONNÊTETÉ : Dans cette réponse conversationnelle, tu n'as PAS exécuté d'édition sur le manuscrit. INTERDIT ABSOLU de dire « Je viens de modifier », « J'ai mis à jour le titre », ou « La modification a été enregistrée ». Si l'auteur voulait une édition directe, invite-le à préciser en une phrase (ex : « Modifie le titre du Chapitre 1 en ... ») pour déclencher l'outil d'édition en direct.
5. Réponds de manière concise, chaleureuse et professionnelle.
6. FORMATAGE : Tu es dans un chat conversationnel. Écris des réponses LISIBLES et naturelles. N'utilise PAS de formatage Markdown excessif : pas de ** autour de chaque mot, pas de listes à puces pour chaque phrase. Utilise le gras (**mot**) UNIQUEMENT pour les termes vraiment importants (max 2-3 par réponse). Privilégie des paragraphes courts et naturels, comme si tu parlais à quelqu'un.
7. SOURCES : Ne cite JAMAIS "[Source: Données factuelles]" ou des sources inventées. Si tu ne disposes PAS de données de recherche web réelles injectées dans le contexte, réponds avec tes connaissances sans inventer de fausses références. Ne cite une source que si elle provient réellement du bloc "DONNÉES FACTUELLES ISSUES DE RECHERCHES WEB" ci-dessus.`;

    const aiMessages: any[] = messages.map((msg: any) => ({
      role: (msg.sender === "ai" || msg.role === "assistant") ? "assistant" : "user",
      content: msg.text || msg.content || "",
    }));

    const chatInput = systemPrompt + aiMessages.map((m: any) => m.content).join("\n");
    const chatRequired = estimateCallCoins(selectedModelName, chatInput, CHAT_EXPECTED_OUTPUT_TOKENS);
    if (balance < chatRequired) return insufficientFunds(chatRequired, balance);

    // Réponse en flux avec repli de fournisseur : une erreur de fournisseur
    // ne coupe pas un flux, elle le termine VIDE — l'assistant « répondait »
    // alors une bulle blanche tant que le crédit Gemini était épuisé.
    let streamed;
    const chatSkipped: number[] = [];
    try {
      streamed = await streamTextWithFallback({
        preferred: selectedModelName,
        start: async (modelId) => {
          const required = estimateCallCoins(modelId, chatInput, CHAT_EXPECTED_OUTPUT_TOKENS);
          if (modelId !== selectedModelName && balance < required) {
            chatSkipped.push(required);
            return null;
          }
          return streamText({
            model: getAiModel(modelId),
            system: systemPrompt,
            messages: aiMessages,
            maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
            async onFinish({ usage, text }) {
              // Un fournisseur en échec n'a rien produit : rien à facturer.
              if (!text) return;
              await deductGenerationCost(
                user.id,
                modelId,
                usage,
                "Assistant IA — conversation",
                {
                  projectId: bodyProjectId || (context as any)?.projectId || null,
                  outputText: text,
                }
              );
            },
          });
        },
      });
    } catch (err) {
      console.error("[chat] conversation impossible :", err instanceof Error ? err.message : err);
      return chatSkipped.length > 0 ? backupTooExpensive(Math.min(...chatSkipped), balance) : aiUnavailable();
    }

    // Le débit vit dans onFinish, qui ne s'exécute que si la génération est
    // lue jusqu'au bout. `done` continue la lecture côté serveur même si le
    // client coupe la connexion, et after() garde la fonction en vie jusqu'au
    // débit : couper juste avant la fin ne donne pas une réponse gratuite.
    after(streamed.done);

    return new Response(streamed.textStream.pipeThrough(new TextEncoderStream()), {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch (error) {
    console.error("Erreur lors du chat IA:", error);
    return NextResponse.json(
      { error: "Erreur de communication avec l'IA." },
      { status: 500 }
    );
  }
}
