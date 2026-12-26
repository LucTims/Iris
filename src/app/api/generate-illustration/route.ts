import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";
import { checkMinimumBalance, deductFixedCoins } from "@/lib/ai/cost-engine";
import { generateWithFallback } from "@/lib/ai/model-fallback";
import {
  pollinationsToken,
  pollinationsReferrer,
  truncatePrompt,
  POLLINATIONS_MODELS,
  GEMINI_IMAGE_MODELS,
} from "@/lib/ai/cover";

export const runtime = "nodejs";
export const maxDuration = 120;

const BUCKET = "manuscript-images";
const ILLUSTRATION_COINS = 20;

const STYLE_MODIFIERS: Record<string, string> = {
  editorial:
    "clean editorial book illustration, modern publishing art, crisp composition, balanced lighting, no text, no letters, no watermark",
  diagram:
    "clean minimalist visual concept illustration, clear structured infographic aesthetic, modern flat vector editorial style, harmonious colors, no text, no letters, no numbers",
  photo:
    "editorial photography, natural cinematic lighting, sharp focus, authentic realistic scene, magazine quality, no text, no watermark",
  watercolor:
    "delicate storybook watercolor illustration, warm inviting palette, hand-painted texture, gentle light, no text, no letters",
};

const RATIOS: Record<string, { width: number; height: number; geminiRatio: string }> = {
  "16:9": { width: 1024, height: 576, geminiRatio: "16:9" },
  "4:3": { width: 1024, height: 768, geminiRatio: "4:3" },
  "1:1": { width: 896, height: 896, geminiRatio: "1:1" },
};

function admin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

async function generateIllustrationBytes(
  prompt: string,
  width: number,
  height: number,
  geminiRatio: string
): Promise<{ bytes: Buffer; contentType: string; model: string }> {
  const failures: string[] = [];
  const token = pollinationsToken();
  const seed = Math.floor(Math.random() * 1_000_000);

  // 1) Pollinations authentifié (gen.pollinations.ai) en priorité si jeton présent
  if (token) {
    for (const model of POLLINATIONS_MODELS) {
      try {
        const params = new URLSearchParams({
          width: String(width),
          height: String(height),
          model,
          nologo: "true",
          seed: String(seed),
          referrer: pollinationsReferrer(),
        });
        const url = `https://gen.pollinations.ai/image/${encodeURIComponent(truncatePrompt(prompt))}?${params.toString()}`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(45_000),
        });
        if (res.ok) {
          const ct = res.headers.get("content-type") || "image/jpeg";
          const bytes = Buffer.from(await res.arrayBuffer());
          if (ct.startsWith("image/") && bytes.length > 500) {
            return { bytes, contentType: ct, model: `pollinations/${model}` };
          }
        }
        failures.push(`pollinations/${model}: HTTP ${res.status}`);
      } catch (err) {
        failures.push(`pollinations/${model}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // 2) Hugging Face FLUX.1-schnell
  const hfKey =
    process.env.HUGGINGFACE_API_KEY ||
    process.env.HF_TOKEN ||
    process.env.HUGGING_FACE_TOKEN ||
    process.env.HUGGINGFACE_TOKEN;
  if (hfKey) {
    try {
      const hfModel = process.env.HF_IMAGE_MODEL || "black-forest-labs/FLUX.1-schnell";
      const res = await fetch(`https://router.huggingface.co/hf-inference/models/${hfModel}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hfKey}`,
          "Content-Type": "application/json",
          Accept: "image/png",
        },
        body: JSON.stringify({
          inputs: prompt,
          parameters: { width, height },
          options: { wait_for_model: true, use_cache: false },
        }),
        signal: AbortSignal.timeout(30_000),
      });
      const ct = res.headers.get("content-type") || "";
      if (res.ok && (ct.startsWith("image/") || ct.includes("octet-stream"))) {
        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.length > 500) {
          return { bytes, contentType: ct.startsWith("image/") ? ct : "image/png", model: `huggingface/${hfModel}` };
        }
      }
      failures.push(`huggingface: HTTP ${res.status}`);
    } catch (err) {
      failures.push(`huggingface: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3) Gemini Image si clé Google active
  const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
  if (googleKey) {
    for (const model of GEMINI_IMAGE_MODELS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "x-goog-api-key": googleKey, "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: geminiRatio } },
            }),
            signal: AbortSignal.timeout(45_000),
          }
        );
        if (res.ok) {
          const data = await res.json();
          const parts = data?.candidates?.[0]?.content?.parts || [];
          for (const part of parts) {
            const inline = part.inlineData || part.inline_data;
            if (inline?.data) {
              const bytes = Buffer.from(inline.data, "base64");
              if (bytes.length > 500) {
                return { bytes, contentType: inline.mimeType || "image/png", model: `google/${model}` };
              }
            }
          }
        }
        failures.push(`google/${model}: HTTP ${res.status}`);
      } catch (err) {
        failures.push(`google/${model}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  throw new Error(`Impossible de générer l'illustration (${failures.join(" | ") || "aucun moteur disponible"})`);
}

/**
 * POST /api/generate-illustration
 * Génère une illustration IA destinée au corps d'un chapitre (éditeur ou chat Iris),
 * l'héberge sur Supabase Storage (`manuscript-images`), et débite 20 pièces.
 */
export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Accès non autorisé. Veuillez vous connecter." }, { status: 401 });
    }

    const rateLimit = await checkRateLimit(`illustration_${user.id}`, 15, 5 * 60 * 1000);
    if (!rateLimit.success) {
      return NextResponse.json({ error: "Trop d'illustrations générées. Patientez quelques instants." }, { status: 429 });
    }

    const body = await req.json();
    const rawPrompt = String(body?.prompt || "").trim();
    const styleKey = String(body?.style || "editorial");
    const ratioKey = String(body?.aspectRatio || "16:9");
    const projectId = body?.projectId ? String(body.projectId) : undefined;
    const bookContext = String(body?.bookContext || "").trim();

    if (!rawPrompt) {
      return NextResponse.json({ error: "Décrivez l'illustration souhaitée." }, { status: 400 });
    }

    if (!(await checkMinimumBalance(user.id, ILLUSTRATION_COINS, supabase))) {
      return NextResponse.json(
        { error: `Fonds insuffisants : ${ILLUSTRATION_COINS} pièces requises pour générer une illustration.` },
        { status: 402 }
      );
    }

    const styleDesc = STYLE_MODIFIERS[styleKey] || STYLE_MODIFIERS.editorial;
    const dims = RATIOS[ratioKey] || RATIOS["16:9"];

    // Traduction / enrichissement rapide en anglais (borné à 10 s, non bloquant)
    let visualPrompt = `${rawPrompt}. ${styleDesc}`;
    try {
      const enriched = await Promise.race([
        generateWithFallback({
          preferred: "gemini-3.6-flash",
          prompt: `Translate and refine this book illustration request into a concise vivid ENGLISH image prompt (max 55 words, single paragraph, NO text/letters/words in the image).\nStyle: ${styleDesc}\n${bookContext ? `Book context: ${bookContext.slice(0, 300)}\n` : ""}Request: "${rawPrompt}"\nReturn ONLY the prompt.`,
        }),
        new Promise<{ text: string }>((_, reject) => setTimeout(() => reject(new Error("timeout")), 10_000)),
      ]);
      if (enriched.text?.trim()) {
        visualPrompt = truncatePrompt(enriched.text.trim(), 550);
      }
    } catch {
      // On garde le prompt direct
    }

    const img = await generateIllustrationBytes(visualPrompt, dims.width, dims.height, dims.geminiRatio);

    const ext = img.contentType.includes("png") ? "png" : img.contentType.includes("webp") ? "webp" : "jpg";
    const objectPath = `${user.id}/illu-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const store = admin();
    const { error: upErr } = await store.storage
      .from(BUCKET)
      .upload(objectPath, img.bytes, { contentType: img.contentType, upsert: false });

    if (upErr) {
      return NextResponse.json({ error: `Échec du stockage de l'illustration : ${upErr.message}` }, { status: 500 });
    }

    const { data: pub } = store.storage.from(BUCKET).getPublicUrl(objectPath);
    const url = pub.publicUrl;

    await deductFixedCoins(
      user.id,
      ILLUSTRATION_COINS,
      `Illustration IA manuscrit (${img.model})`,
      { project_id: projectId || null, engine: img.model },
      supabase
    );

    try {
      await supabase.from("ai_usage").insert({
        user_id: user.id,
        project_id: projectId || null,
        action: "generate_illustration",
        model: img.model,
      });
    } catch {
      /* non bloquant */
    }

    return NextResponse.json({
      url,
      model: img.model,
      charged: ILLUSTRATION_COINS,
      width: dims.width,
      height: dims.height,
    });
  } catch (error) {
    console.error("[generate-illustration] Erreur:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Impossible de générer l'illustration." },
      { status: 502 }
    );
  }
}
