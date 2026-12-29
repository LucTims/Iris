import { createClient as createAdminClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkRateLimit } from "@/lib/ratelimit";
import { generateWithFallback } from "@/lib/ai/model-fallback";
import { checkMinimumBalance, deductFixedCoins } from "@/lib/ai/cost-engine";
import { COVER_IMAGE_COINS, COVER_STANDARD_COINS } from "@/lib/ai/pricing";
import {
  buildCoverPrompt,
  pollinationsUrl,
  pollinationsToken,
  truncatePrompt,
  COVER_WIDTH,
  COVER_HEIGHT,
  GEMINI_IMAGE_MODELS,
  IMAGEN_MODEL,
  POLLINATIONS_MODELS,
  type CoverEngine,
} from "@/lib/ai/cover";

/**
 * Génération de couverture, partagée entre la route HTTP /api/generate-cover
 * (session navigateur) et l'outil MCP `generate_cover` (clé API).
 *
 * L'outil MCP appelait auparavant la route HTTP par un fetch serveur-à-serveur,
 * sans cookies : la route exigeait une session et répondait 401 à chaque fois.
 * La logique (prompt, moteurs, stockage, facturation, traçabilité, limite de
 * débit) vit désormais ici et prend l'identité de l'utilisateur en paramètre ;
 * chaque point d'entrée garde sa propre authentification.
 */

const COVERS_BUCKET = "covers";

type GeneratedImage = { bytes: Buffer; contentType: string };

/** Jeton Hugging Face — accepte plusieurs variantes d'environnement. */
function hfToken(): string | undefined {
  return (
    process.env.HUGGINGFACE_API_KEY ||
    process.env.HF_TOKEN ||
    process.env.HUGGING_FACE_TOKEN ||
    process.env.HUGGINGFACE_TOKEN
  );
}

/** Modèle d'image HF (surchargeable via env). FLUX.1-schnell = rapide (4 étapes). */
const HF_IMAGE_MODEL = process.env.HF_IMAGE_MODEL || "black-forest-labs/FLUX.1-schnell";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Une réponse n'est exploitable que si c'est vraiment une image non tronquée. */
function assertImagePayload(bytes: Buffer, contentType: string, provider: string): void {
  if (!contentType.startsWith("image/") && !contentType.includes("octet-stream")) {
    throw new Error(`${provider} a répondu ${contentType || "sans type"} au lieu d'une image.`);
  }
  if (bytes.length < 500) {
    throw new Error(`${provider} a renvoyé une image vide (${bytes.length} octets).`);
  }
}

/**
 * Génère une image via Hugging Face Inference avec gestion intelligente du cold-start et retries.
 */
async function generateWithHuggingFace(prompt: string): Promise<GeneratedImage> {
  const token = hfToken();
  if (!token) {
    throw new Error("HUGGINGFACE_API_KEY manquant côté serveur.");
  }

  const endpoints = [
    `https://router.huggingface.co/hf-inference/models/${HF_IMAGE_MODEL}`,
    `https://api-inference.huggingface.co/models/${HF_IMAGE_MODEL}`,
  ];

  let lastErr = "";
  for (const url of endpoints) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 25000);

        const res = await fetch(url, {
          method: "POST",
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "image/png",
          },
          body: JSON.stringify({
            inputs: prompt,
            parameters: { width: COVER_WIDTH, height: COVER_HEIGHT },
            options: { wait_for_model: true, use_cache: false },
          }),
        });
        clearTimeout(timeout);

        const ct = res.headers.get("content-type") || "";

        if (res.ok && (ct.startsWith("image/") || ct.includes("octet-stream"))) {
          const bytes = Buffer.from(await res.arrayBuffer());
          if (bytes.length > 500) {
            return { bytes, contentType: ct.startsWith("image/") ? ct : "image/png" };
          }
        }

        const text = await res.text();
        lastErr = `${res.status} ${text.slice(0, 200)}`;

        // 503 ou en cours de chargement
        if (res.status === 503 || /loading|currently loading|estimated_time/i.test(text)) {
          let waitMs = 5000;
          try {
            const j = JSON.parse(text);
            if (j.estimated_time) waitMs = Math.min(20000, Math.ceil(j.estimated_time * 1000) + 1000);
          } catch { /* défaut */ }
          await sleep(waitMs);
          continue;
        }

        if (res.status === 404) break; // tenter endpoint suivant
        if (res.status === 401 || res.status === 403) {
          throw new Error(`Jeton HF invalide (${res.status})`);
        }

        await sleep(1500 * (attempt + 1));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        lastErr = msg;
        await sleep(1000 * (attempt + 1));
      }
    }
  }
  throw new Error(`Hugging Face indisponible: ${lastErr}`);
}

function admin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/** Récupère une image distante et renvoie ses octets + type MIME. */
async function fetchImageBytes(url: string, provider = "Le fournisseur d'image"): Promise<GeneratedImage> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  let res: Response;
  try {
    res = await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 160);
    const err = new Error(`${provider} ${res.status}${detail ? `: ${detail}` : ""}`) as Error & {
      status?: number;
      retryAfter?: number;
    };
    err.status = res.status;
    const ra = Number(res.headers.get("retry-after"));
    if (Number.isFinite(ra) && ra > 0) err.retryAfter = ra * 1000;
    throw err;
  }

  // Sans ce contrôle, une page d'erreur HTML renvoyée en 200 était stockée
  // telle quelle comme « couverture » : l'auteur voyait une image cassée.
  const contentType = res.headers.get("content-type") || "";
  const bytes = Buffer.from(await res.arrayBuffer());
  assertImagePayload(bytes, contentType, provider);

  return { bytes, contentType: contentType.startsWith("image/") ? contentType : "image/jpeg" };
}

/**
 * Pollinations (moteur GRATUIT) avec repli de modèle et backoff.
 *
 * Trois correctifs par rapport à la version précédente, qui échouait de façon
 * quasi systématique en production :
 *   1. `nologo=true` est un paramètre RÉSERVÉ aux comptes authentifiés. Envoyé
 *      sans jeton, il faisait rejeter la requête. Il n'est plus ajouté que si
 *      `POLLINATIONS_TOKEN` est configuré.
 *   2. Le quota anonyme est d'UNE requête toutes les 15 secondes, par IP — et
 *      les fonctions serverless partagent leurs IP de sortie. Sans backoff, le
 *      moindre 429 tuait la génération. On réessaie maintenant en respectant
 *      `Retry-After`.
 *   3. Le prompt (enrichi par Gemini, souvent 1 000+ caractères) produisait une
 *      URL trop longue : il est tronqué côté `pollinationsUrl`.
 */
async function generateWithPollinations(prompt: string): Promise<GeneratedImage> {
  const token = pollinationsToken();
  const seed = Math.floor(Math.random() * 1_000_000);
  let lastErr = "Pollinations injoignable";

  for (const model of POLLINATIONS_MODELS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const url = pollinationsUrl(prompt, { seed, model, authenticated: Boolean(token) });
        if (!token) return await fetchImageBytes(url, `Pollinations (${model})`);

        // Avec jeton : requête authentifiée (quota plus élevé, `nologo` autorisé).
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 60000);
        let res: Response;
        try {
          res = await fetch(url, {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
          });
        } finally {
          clearTimeout(timeout);
        }

        if (!res.ok) {
          const detail = (await res.text().catch(() => "")).slice(0, 160);
          const e = new Error(`Pollinations (${model}) ${res.status}: ${detail}`) as Error & {
            status?: number;
            retryAfter?: number;
          };
          e.status = res.status;
          const ra = Number(res.headers.get("retry-after"));
          if (Number.isFinite(ra) && ra > 0) e.retryAfter = ra * 1000;
          throw e;
        }

        const ct = res.headers.get("content-type") || "";
        const bytes = Buffer.from(await res.arrayBuffer());
        assertImagePayload(bytes, ct, `Pollinations (${model})`);
        return { bytes, contentType: ct.startsWith("image/") ? ct : "image/jpeg" };
      } catch (err) {
        const status = (err as { status?: number }).status;
        lastErr = err instanceof Error ? err.message : String(err);

        // 4xx autre que 429 = requête invalide : changer de modèle plutôt que d'insister.
        if (status && status !== 429 && status < 500) break;

        const retryAfter = (err as { retryAfter?: number }).retryAfter;
        await sleep(retryAfter ?? Math.min(16000, 4000 * (attempt + 1)));
      }
    }
  }

  throw new Error(`Pollinations indisponible: ${lastErr}`);
}

/** Clé Google — le SDK accepte deux noms de variable selon les déploiements. */
function googleKey(): string | undefined {
  return process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
}

/**
 * Gemini Image (« nano banana ») via `generateContent`.
 *
 * C'est le moteur premium qui fonctionne réellement ici : il réutilise la clé
 * Google qui sert déjà à toute la rédaction. Imagen (`:predict`, plus bas) est
 * conservé en repli mais n'est ouvert qu'aux clés Google avec facturation
 * activée — il répondait 403 sur une clé AI Studio standard, ce qui faisait
 * dégringoler le premium jusqu'au repli gratuit... lui-même cassé.
 */
async function generateWithGeminiImage(prompt: string): Promise<GeneratedImage & { usedModel: string }> {
  const key = googleKey();
  if (!key) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY manquante côté serveur.");

  const basePayload = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
  };
  // Certains modèles refusent `imageConfig` : on retente alors sans configuration.
  const payloads: Array<Record<string, unknown>> = [
    {
      ...basePayload,
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "2:3" } },
    },
    { ...basePayload, generationConfig: { responseModalities: ["IMAGE"] } },
    basePayload,
  ];

  let lastErr = "";
  for (const model of GEMINI_IMAGE_MODELS) {
    for (const body of payloads) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 60000);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            signal: controller.signal,
            headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        );

        if (!res.ok) {
          lastErr = `${model} ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`;
          // 404 = modèle inconnu pour cette clé → inutile d'essayer les autres corps.
          if (res.status === 404) break;
          continue;
        }

        const data = await res.json();
        const blockReason = data?.promptFeedback?.blockReason;
        if (blockReason) {
          throw new Error(`Prompt refusé par Gemini (${blockReason}).`);
        }

        const parts: Array<Record<string, { data?: string; mimeType?: string; mime_type?: string }>> =
          data?.candidates?.[0]?.content?.parts || [];
        for (const part of parts) {
          const inline = part.inlineData || part.inline_data;
          if (inline?.data) {
            const bytes = Buffer.from(inline.data, "base64");
            const contentType = inline.mimeType || inline.mime_type || "image/png";
            assertImagePayload(bytes, contentType, `Gemini Image (${model})`);
            return { bytes, contentType, usedModel: `google/${model}` };
          }
        }
        lastErr = `${model}: réponse sans image exploitable`;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  throw new Error(`Gemini Image indisponible: ${lastErr}`);
}

/**
 * Google Imagen via l'API REST Generative Language (`:predict`).
 * Repli premium : nécessite une clé Google avec facturation activée.
 */
async function generateWithImagen(prompt: string): Promise<GeneratedImage> {
  const key = googleKey();
  if (!key) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY manquante côté serveur.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${IMAGEN_MODEL}:predict`,
      {
        method: "POST",
        signal: controller.signal,
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: {
            sampleCount: 1,
            aspectRatio: "9:16",
            personGeneration: "allow_adult",
          },
        }),
      }
    );

    if (!res.ok) {
      throw new Error(`Imagen ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }

    const data = await res.json();
    const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
    if (!b64) throw new Error("Réponse Imagen sans image exploitable.");

    const bytes = Buffer.from(b64, "base64");
    const contentType = data?.predictions?.[0]?.mimeType || "image/png";
    assertImagePayload(bytes, contentType, "Imagen");
    return { bytes, contentType };
  } finally {
    clearTimeout(timeout);
  }
}

/** OpenAI Images — `gpt-image-1` d'abord, repli `dall-e-3`. */
async function generateWithOpenAI(prompt: string): Promise<GeneratedImage & { usedModel: string }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY manquante côté serveur.");

  // `gpt-image-1` renvoie toujours du base64 (pas de response_format) ;
  // `dall-e-3` exige response_format pour éviter une URL éphémère.
  const attempts: Array<Record<string, unknown>> = [
    { model: "gpt-image-1", prompt, n: 1, size: "1024x1536", quality: "high" },
    { model: "dall-e-3", prompt, n: 1, size: "1024x1792", quality: "hd", style: "vivid", response_format: "b64_json" },
  ];

  let lastErr = "";
  for (const body of attempts) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      const res = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        signal: controller.signal,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        const data = await res.json();
        const b64 = data?.data?.[0]?.b64_json;
        if (b64) {
          return {
            bytes: Buffer.from(b64, "base64"),
            contentType: "image/png",
            usedModel: `openai/${body.model}`,
          };
        }
        lastErr = "réponse OpenAI sans image";
      } else {
        lastErr = `${res.status} ${(await res.text()).slice(0, 200)}`;
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error(`OpenAI Images indisponible: ${lastErr}`);
}

/** Erreur portant le détail de TOUS les moteurs essayés, pour un diagnostic exploitable. */
class ImagePipelineError extends Error {
  constructor(public failures: string[]) {
    super(`Aucun moteur d'image disponible: ${failures.join(" | ") || "raison inconnue"}`);
    this.name = "ImagePipelineError";
  }
}

/**
 * Pipeline de génération multi-moteurs, tolérant à la panne.
 *
 * En mode premium on essaie, dans l'ordre : Gemini Image → Imagen → OpenAI →
 * Hugging Face FLUX. Le repli Pollinations reste tenté en dernier pour que
 * l'auteur obtienne une image malgré tout, mais il est signalé comme NON
 * premium (`premium: false`) afin de ne pas facturer 200 pièces pour une
 * image gratuite.
 */
async function executeImagePipeline(
  prompt: string,
  engine: CoverEngine
): Promise<{ bytes: Buffer; contentType: string; usedModel: string; premium: boolean; failures: string[] }> {
  const failures: string[] = [];

  const record = (label: string, err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${label}: ${msg}`);
    console.warn(`[generate-cover] ${label} indisponible:`, msg);
  };

  if (engine === "premium") {
    if (googleKey()) {
      try {
        const img = await generateWithGeminiImage(prompt);
        return { ...img, premium: true, failures };
      } catch (err) {
        record("gemini-image", err);
      }

      try {
        const img = await generateWithImagen(prompt);
        return { ...img, usedModel: `google/${IMAGEN_MODEL}`, premium: true, failures };
      } catch (err) {
        record("imagen", err);
      }
    } else {
      failures.push("google: clé absente");
    }

    if (process.env.OPENAI_API_KEY) {
      try {
        const img = await generateWithOpenAI(prompt);
        return { ...img, premium: true, failures };
      } catch (err) {
        record("openai", err);
      }
    } else {
      failures.push("openai: clé absente");
    }

    if (hfToken()) {
      try {
        const hf = await generateWithHuggingFace(prompt);
        return { ...hf, usedModel: `huggingface/${HF_IMAGE_MODEL}`, premium: true, failures };
      } catch (err) {
        record("huggingface", err);
      }
    } else {
      failures.push("huggingface: clé absente");
    }
  }

  // Mode standard : Pollinations authentifié (gen.pollinations.ai, rapide et fiable)
  // en priorité quand un jeton est présent, sinon Hugging Face FLUX puis Pollinations anonyme.
  if (engine !== "premium" && pollinationsToken()) {
    try {
      const authPolli = await generateWithPollinations(prompt);
      return { ...authPolli, usedModel: "pollinations/flux", premium: false, failures };
    } catch (err) {
      record("pollinations", err);
    }
  }

  if (engine !== "premium" && hfToken()) {
    try {
      const hf = await generateWithHuggingFace(prompt);
      return { ...hf, usedModel: `huggingface/${HF_IMAGE_MODEL}`, premium: false, failures };
    } catch (err) {
      record("huggingface", err);
    }
  }

  // Repli gratuit : Pollinations (si pas déjà tenté ci-dessus).
  if (engine === "premium" || !pollinationsToken()) {
    try {
      const fallback = await generateWithPollinations(prompt);
      return { ...fallback, usedModel: "pollinations/flux", premium: false, failures };
    } catch (err) {
      record("pollinations", err);
    }
  }

  throw new ImagePipelineError(failures);
}

/** Modèle de la direction artistique (traduction + enrichissement du prompt). */
const ART_DIRECTION_MODEL = "gemini-3.6-flash";

/**
 * Délai maximal de la direction artistique, repli de fournisseur compris :
 * au-delà, on génère l'image avec la consigne d'origine plutôt que de faire
 * attendre l'auteur.
 */
const ART_DIRECTION_TIMEOUT_MS = 20_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`délai dépassé (${ms} ms)`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export interface GenerateCoverInput {
  projectId?: string;
  engine: CoverEngine;
  prompt?: string;
}

export interface GenerateCoverOptions {
  /**
   * Client utilisé pour lire le projet, vérifier le solde, débiter les pièces
   * et tracer `ai_usage`. Route HTTP : client de session (cookies) ; MCP :
   * client service-role (pas de session, `process_ai_cost` l'accepte pour
   * n'importe quel utilisateur). Toujours passé EXPLICITEMENT au moteur de
   * coûts : sans session, son repli sur le client cookies ne débiterait rien.
   */
  db: SupabaseClient;
  /** Client Storage (service-role). Par défaut, un client service-role dédié. */
  storage?: SupabaseClient;
  /**
   * Exige que `projectId` désigne un projet de `userId` (sinon 404, AVANT
   * toute génération ou facturation) puis y applique la couverture
   * (`projects.cover_url`). Utilisé par MCP ; la route HTTP laisse l'interface
   * décider de l'application.
   */
  applyToProject?: boolean;
}

export type GenerateCoverResult =
  | {
      ok: true;
      url: string;
      /** Ce qui a RÉELLEMENT été produit, pas ce qui a été demandé. */
      engine: CoverEngine;
      requestedEngine: CoverEngine;
      downgraded: boolean;
      charged: number;
      width: number;
      height: number;
      model: string;
      /** Projet de l'utilisateur, s'il a été trouvé. */
      project: { id: string; title: string | null } | null;
      /** `cover_url` mise à jour (uniquement avec `applyToProject`). */
      applied: boolean;
      applyError?: string;
    }
  | { ok: false; status: 404 | 402 | 429 | 502; error: string; detail?: string[] };

/**
 * Génère une couverture pour `userId` : limite de débit, prompt, direction
 * artistique, pipeline d'image, stockage sous `covers/${userId}/...`,
 * facturation et traçabilité. Les erreurs inattendues sont propagées
 * (exception) : à l'appelant de les traduire (500 côté HTTP).
 */
export async function generateCoverForUser(
  userId: string,
  input: GenerateCoverInput,
  opts: GenerateCoverOptions
): Promise<GenerateCoverResult> {
  const { db } = opts;
  const { projectId, engine, prompt: userPrompt } = input;

  const rateLimit = await checkRateLimit(`cover_${userId}`, 15, 5 * 60 * 1000);
  if (!rateLimit.success) {
    return { ok: false, status: 429, error: "Trop de générations de couverture. Veuillez patienter un moment." };
  }

  // Métadonnées du projet pour contextualiser si nécessaire
  let meta: { title?: string; subtitle?: string; category?: string; synopsis?: string; tone?: string; audience?: string } = {};
  let project: { id: string; title: string | null } | null = null;
  let chaptersContext = "";

  if (projectId) {
    const { data } = await db
      .from("projects")
      .select("id, title, subtitle, category, synopsis, tone, audience")
      .eq("id", projectId)
      .eq("user_id", userId)
      .maybeSingle();
    if (data) {
      meta = data;
      project = { id: data.id, title: data.title ?? null };
    }

    // Récupère les premiers chapitres ou le plan pour nourrir la direction artistique
    try {
      const { data: chaptersData } = await db
        .from("chapters")
        .select("number, title, content")
        .eq("project_id", projectId)
        .order("number", { ascending: true })
        .limit(6);

      if (chaptersData && chaptersData.length > 0) {
        chaptersContext = chaptersData
          .map((c) => {
            const clean = (c.content || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
            return `Chapitre ${c.number} (${c.title}): ${clean.slice(0, 180)}`;
          })
          .join("\n");
      }
    } catch {
      // Tolérant si la table chapters est indisponible
    }
  }

  // Appliquer la couverture suppose un projet appartenant à l'utilisateur :
  // on le vérifie AVANT de générer ou de facturer quoi que ce soit.
  if (opts.applyToProject && !project) {
    return { ok: false, status: 404, error: "Projet introuvable." };
  }

  const basePrompt = buildCoverPrompt({ ...meta, userPrompt });

  // Vérification du solde AVANT toute génération — les deux modes sont payants.
  const requiredCoins = engine === "premium" ? COVER_IMAGE_COINS : COVER_STANDARD_COINS;
  if (!(await checkMinimumBalance(userId, requiredCoins, db))) {
    return {
      ok: false,
      status: 402,
      error: `Fonds insuffisants : ${requiredCoins} pièces requises pour une couverture ${engine === "premium" ? "premium" : "standard"}.`,
    };
  }

  // Direction artistique IA via Gemini : traduit et enrichit le prompt en
  // anglais professionnel en s'ancrant profondément dans l'histoire du livre.
  // Repli automatique : Gemini -> OpenAI -> Claude, borné à 20 s.
  let finalPrompt = basePrompt;
  try {
    const userPromptClean = (userPrompt || "").trim();
    const storyDetails: string[] = [
      meta.title ? `Title: "${meta.title}"` : "",
      meta.subtitle ? `Subtitle: "${meta.subtitle}"` : "",
      meta.category ? `Genre/Category: "${meta.category}"` : "",
      meta.tone ? `Tone & Atmosphere: "${meta.tone}"` : "",
      meta.audience ? `Target Audience: "${meta.audience}"` : "",
      meta.synopsis ? `Story premise / synopsis: "${meta.synopsis}"` : "",
      chaptersContext ? `Key chapters & narrative context:\n${chaptersContext}` : "",
    ].filter(Boolean);

    const storyDescription = storyDetails.join("\n");

    const artDirectionPrompt = `You are a world-renowned visual art director and master concept artist creating multimillion-dollar bestseller book covers and cinematic movie posters.

${storyDescription ? `BOOK DETAILS & STORY CONTEXT:
${storyDescription}
` : ""}
${userPromptClean ? `AUTHOR'S SPECIFIC REQUEST:
"${userPromptClean}"

TASK: Interpret the author's request within the authentic world, characters, time period, culture, and storyline of this specific book. The visual elements MUST belong to this book's universe.` : `TASK: Identify the single most iconic, dramatic, visually captivating scene or central symbolic metaphor that authentically represents this specific book's narrative and world.`}

ESSENTIAL REQUIREMENTS:
1. Deep Story Alignment: The visual elements (lighting, architecture, landscape, attire, characters, mood) MUST strictly match the genre, era, culture, and storyline of this book. Never add generic fantasy or sci-fi elements if the book is realistic, contemporary, or historical.
2. Translate into breathtaking, vivid, evocative ENGLISH.
3. Aesthetic quality: "cinematic masterpiece, dramatic lighting, volumetric god rays, rich vibrant color harmony, Octane Render, 8k resolution, razor sharp focus, award-winning illustration".
4. Composition: Full-bleed vertical portrait orientation (2:3 or 9:16 aspect ratio).
5. NEVER include words like "book cover", "book lying on desk", "pages", "paper", "reading", "spine". Describe ONLY the visual scene directly.
6. Absolutely NO typography, NO letters, NO text, NO numbers, NO watermark.
7. HARD LIMIT: 80 words maximum, a single dense paragraph. Be concise and concrete, never verbose.
8. Return strictly the prompt text only, without quotes or preface.`;

    const { text } = await withTimeout(
      generateWithFallback({
        preferred: ART_DIRECTION_MODEL,
        prompt: artDirectionPrompt,
      }),
      ART_DIRECTION_TIMEOUT_MS
    );
    if (text.trim()) {
      finalPrompt = truncatePrompt(text.trim());
    }
  } catch (e) {
    console.warn("[generate-cover] enrichissement prompt ignoré:", e);
  }

  // 1) Génération d'image via le pipeline résilient
  let generated: { bytes: Buffer; contentType: string; usedModel: string; premium: boolean; failures: string[] };
  try {
    generated = await executeImagePipeline(finalPrompt, engine);
  } catch (genErr) {
    const failures = genErr instanceof ImagePipelineError ? genErr.failures : [];
    console.error("[generate-cover] Échec total du pipeline:", failures.join(" | ") || genErr);
    return {
      ok: false,
      status: 502,
      error:
        "Impossible de générer l'image pour le moment. Les moteurs d'image sont tous indisponibles ou mal configurés.",
      // Détail technique exploitable côté support : sans lui, une clé
      // absente restait totalement invisible.
      detail: failures,
    };
  }

  // 2) Stockage dans Supabase Storage (avec repli Data URL si Storage indisponible)
  let url: string;
  try {
    const ext = generated.contentType.includes("png") ? "png" : generated.contentType.includes("webp") ? "webp" : "jpg";
    const objectPath = `${userId}/${projectId || "sans-projet"}-${Date.now()}.${ext}`;
    const store = opts.storage ?? admin();
    const { error: upErr } = await store.storage
      .from(COVERS_BUCKET)
      .upload(objectPath, generated.bytes, { contentType: generated.contentType, upsert: true });

    if (upErr) {
      console.warn("[generate-cover] Upload Supabase Storage échoué, repli Data URL:", upErr.message);
      url = `data:${generated.contentType};base64,${generated.bytes.toString("base64")}`;
    } else {
      const { data: pub } = store.storage.from(COVERS_BUCKET).getPublicUrl(objectPath);
      url = pub?.publicUrl || `data:${generated.contentType};base64,${generated.bytes.toString("base64")}`;
    }
  } catch (storageErr) {
    console.warn("[generate-cover] Exception Storage, repli Data URL:", storageErr);
    url = `data:${generated.contentType};base64,${generated.bytes.toString("base64")}`;
  }

  // 3) Débit des pièces. Premium (200) uniquement si un moteur réellement
  //    premium a produit l'image ; sinon tarif standard (20), qui couvre aussi
  //    la direction artistique IA. Le mode « gratuit » n'existe plus : rien
  //    n'empêchait un compte de générer des milliers d'images par jour.
  const billedPremium = engine === "premium" && generated.premium;
  const chargedCoins = billedPremium ? COVER_IMAGE_COINS : COVER_STANDARD_COINS;
  if (engine === "premium" && !billedPremium) {
    // Diagnostic explicite dans les logs : sans cela, une clé premium
    // manquante restait totalement invisible côté exploitation.
    console.error(
      "[generate-cover] Mode premium demandé mais AUCUN moteur premium disponible — " +
        "image standard servie, tarif standard débité. Causes :",
      generated.failures.join(" | ") || "inconnue"
    );
  }
  await deductFixedCoins(
    userId,
    chargedCoins,
    `Couverture ${billedPremium ? "premium" : "standard"} (${generated.usedModel})`,
    { project_id: projectId || null, engine: generated.usedModel },
    db
  );

  // Traçabilité best-effort
  try {
    await db.from("ai_usage").insert({
      user_id: userId,
      project_id: projectId || null,
      action: `generate_cover_${billedPremium ? "premium" : "free"}`,
      model: generated.usedModel,
    });
  } catch { /* non bloquant */ }

  // 4) Application au projet (MCP) : filtrée sur user_id, en plus du contrôle
  //    de propriété fait plus haut.
  let applied = false;
  let applyError: string | undefined;
  if (opts.applyToProject && project) {
    const { error: updateError } = await db
      .from("projects")
      .update({ cover_url: url })
      .eq("id", project.id)
      .eq("user_id", userId);
    if (updateError) applyError = updateError.message;
    else applied = true;
  }

  return {
    ok: true,
    url,
    engine: billedPremium ? "premium" : "free",
    requestedEngine: engine,
    downgraded: engine === "premium" && !billedPremium,
    charged: chargedCoins,
    width: COVER_WIDTH,
    height: COVER_HEIGHT,
    model: generated.usedModel,
    project,
    applied,
    ...(applyError ? { applyError } : {}),
  };
}
