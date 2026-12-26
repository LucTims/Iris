import { google } from "@ai-sdk/google";
import { createOpenAI, openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";
import { generateText, type ToolSet } from "ai";

/**
 * Web search grounding helpers (zero additional cost).
 *
 * IMPORTANT — API compatibility:
 * With @ai-sdk/google v4 + ai v7, the old `useSearchGrounding: true` model
 * option no longer exists. Google Search grounding is now exposed as a
 * provider-executed TOOL: `google.tools.googleSearch()`, passed via the
 * `tools` parameter of streamText/generateText. Google runs the search
 * server-side and grounds the answer in the same generation (no extra
 * client round-trip, included in the Gemini API pricing already paid).
 *
 * Strategy (robust — never breaks the main answer):
 * The googleSearch tool is UNRELIABLE inside a streaming call
 * (streamText + toTextStreamResponse can abort the stream). So we never
 * attach it to the streaming generation. Instead, for EVERY model, we run
 * a lightweight NON-streaming pre-flight call (fetchSearchContext) that
 * uses the googleSearch tool, wrapped in try/catch, to collect real facts.
 * Those facts are injected into the prompt as plain text, and the final
 * answer is then streamed without any tool. If grounding fails (key without
 * grounding access, SDK mismatch, quota…), the pre-flight degrades to an
 * empty/soft note and the model still answers from its own knowledge.
 */

/** Identifiants par défaut des fournisseurs compatibles OpenAI (surchargeables par env). */
export const DEFAULT_MISTRAL_MODEL = "mistral-small-latest";
export const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

export function mistralModelId(): string {
  return process.env.MISTRAL_MODEL?.trim() || DEFAULT_MISTRAL_MODEL;
}

export function groqModelId(): string {
  const raw = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  return raw.startsWith("groq/") ? raw : `groq/${raw}`;
}

export function openRouterModelId(): string {
  return process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
}

export function getAiModel(modelId: string) {
  const lower = (modelId || "").toLowerCase();

  if (lower.startsWith("mistral")) {
    const mistral = createOpenAI({
      baseURL: "https://api.mistral.ai/v1",
      apiKey: process.env.MISTRAL_API_KEY || "",
    });
    return mistral.chat(modelId);
  }

  if (lower.startsWith("groq/")) {
    const groq = createOpenAI({
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: process.env.GROQ_API_KEY || "",
    });
    return groq.chat(modelId.slice("groq/".length));
  }

  if (lower.startsWith("openrouter/") || lower.endsWith(":free")) {
    const openrouter = createOpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: process.env.OPENROUTER_API_KEY || "",
      headers: {
        "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "https://irisboom.online",
        "X-Title": "Iris",
      },
    });
    const rawModel =
      lower.startsWith("openrouter/") && lower !== "openrouter/free"
        ? modelId.slice("openrouter/".length)
        : modelId;
    return openrouter.chat(rawModel);
  }

  if (lower.startsWith("gpt-") || lower.startsWith("chatgpt") || lower.startsWith("o1") || lower.startsWith("o3")) {
    const mappedOpenAi = lower.includes("mini") ? "gpt-4o-mini" : "gpt-4o";
    return openai(mappedOpenAi);
  } else if (lower.startsWith("claude")) {
    // Les anciens identifiants ("claude-3-5-sonnet-20240620", proposés pendant
    // des mois dans l'éditeur et encore présents en base) sont routés vers la
    // génération actuelle : un livre écrit avec un modèle de deux générations
    // de retard explique à lui seul une bonne part de l'écart de qualité
    // ressenti face à une conversation Claude ou ChatGPT d'aujourd'hui.
    const mappedClaude = lower.includes("haiku") ? "claude-haiku-4-5-20251001" : "claude-sonnet-5";
    return anthropic(mappedClaude);
  } else {
    // Par défaut Gemini (surchargeable via GEMINI_DEFAULT_MODEL, ex. gemini-2.5-flash en Free Tier)
    const defaultGemini = process.env.GEMINI_DEFAULT_MODEL?.trim() || "gemini-3.6-flash";
    const mappedGemini = lower.includes("pro") ? "gemini-2.5-pro" : defaultGemini;
    return google(mappedGemini);
  }
}


function isGeminiModel(modelId: string): boolean {
  const lower = (modelId || "").toLowerCase();
  return (
    !lower.startsWith("gpt-") &&
    !lower.startsWith("claude") &&
    !lower.startsWith("mistral") &&
    !lower.startsWith("groq/") &&
    !lower.startsWith("openrouter/") &&
    !lower.endsWith(":free")
  );
}

/**
 * Returns the `tools` object to pass to streamText/generateText so the model
 * can search Google in real time. Only Gemini models support native Google
 * grounding, so we return the tool only for them (and only when web search is
 * enabled). For every other case we return `undefined` — passing that to the
 * `tools` param is a safe no-op.
 *
 * Defensive: if the running SDK build does not expose google.tools.googleSearch
 * we return undefined instead of throwing, so a route never 500s over search.
 */
export function getSearchTools(modelId: string, useWebSearch: boolean) {
  if (!useWebSearch || !isGeminiModel(modelId)) return undefined;
  try {
    const tools = (google as unknown as { tools?: { googleSearch?: (args: object) => unknown } }).tools;
    if (tools && typeof tools.googleSearch === "function") {
      return { google_search: tools.googleSearch({}) } as ToolSet;
    }
  } catch (err) {
    console.warn("Google Search tool unavailable, continuing without grounding:", err);
  }
  return undefined;
}

/**
 * Runs a quick NON-streaming Gemini + Google Search call to collect
 * real-world facts, then returns them as a context block to inject into the
 * prompt. Runs for EVERY model (Gemini included) because the search tool is
 * unreliable inside the streamed answer. Returns an empty string when search
 * is disabled, and a soft note (never throws) when grounding is unavailable
 * so the caller can still answer from the model's own knowledge.
 */
export async function fetchSearchContext(
  _modelId: string,
  useWebSearch: boolean,
  searchQuery: string,
  /**
   * Facturation du pré-flight (appel IA réel). Les routes tarifées à la page
   * (chapitre, réécriture, plan) l'incluent dans leur prix ; le chat, lui,
   * doit le payer à part, sinon chaque message déclenchait un appel offert.
   */
  onUsage?: (usage: unknown, text: string) => Promise<unknown>
): Promise<string> {
  if (!useWebSearch) return "";
  if (!searchQuery || !searchQuery.trim()) return "";
  // En mode fournisseurs gratuits prioritaires (ou sans clé Google), on évite
  // un pré-flight Gemini voué à l'échec qui ralentirait chaque appel.
  if (
    process.env.AI_PREFER_FREE_PROVIDERS === "true" ||
    !(process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY)
  ) {
    return "";
  }

  const geminiFlash = process.env.GEMINI_DEFAULT_MODEL?.trim() || "gemini-3.6-flash";
  const tools = getSearchTools(geminiFlash, true);
  // Grounding tool not available in this SDK build: skip silently, the
  // model will answer from its own knowledge.
  if (!tools) return "";

  // GARDE-FOU CRITIQUE : ce pré-flight s'exécute AVANT le stream principal et
  // partage le même budget de temps (maxDuration = 60 s). Un try/catch seul ne
  // protège PAS d'un appel qui « pend » (grounding Google lent, throttlé ou
  // bloqué) : sans limite, il peut consommer toute la fenêtre et faire tuer la
  // génération principale → le stream se coupe sans texte et onFinish (donc le
  // débit des pièces) ne s'exécute jamais. On borne donc l'appel avec un
  // AbortController : passé le délai, on annule et on continue SANS grounding
  // (le modèle répond depuis ses connaissances). La recherche web est un bonus,
  // jamais un point de défaillance de l'écriture du livre.
  const controller = new AbortController();
  const PREFLIGHT_TIMEOUT_MS = 12_000;
  const timeout = setTimeout(() => controller.abort(), PREFLIGHT_TIMEOUT_MS);

  try {
    const { text, usage } = await generateText({
      model: google(geminiFlash),
      tools,
      abortSignal: controller.signal,
      prompt: `Recherche des données factuelles récentes et vérifiées sur le sujet suivant. Retourne UNIQUEMENT une liste de faits clés avec leurs sources (URLs). Pas de commentaire, pas d'introduction. Maximum 10 faits.\n\nSujet : ${searchQuery}`,
    });
    if (onUsage) {
      try {
        await onUsage(usage, text || "");
      } catch (billErr) {
        console.warn("Facturation du pré-flight de recherche échouée:", billErr);
      }
    }
    return text && text.trim()
      ? `\n\n--- DONNÉES FACTUELLES ISSUES DE RECHERCHES WEB (à utiliser en priorité) ---\n${text}\n--- FIN DES DONNÉES FACTUELLES ---\n`
      : "";
  } catch (err) {
    // Inclut l'annulation par timeout (AbortError) : dans tous les cas on
    // dégrade proprement vers « pas de grounding » sans jamais bloquer la suite.
    console.warn("Web search pre-flight ignoré (non bloquant):", err);
    return "";
  } finally {
    clearTimeout(timeout);
  }
}

