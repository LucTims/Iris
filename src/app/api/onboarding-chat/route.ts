import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";
import { generateWithFallback } from "@/lib/ai/model-fallback";
import { DEFAULT_WRITING_MODEL } from "@/lib/ai/pricing";
import {
  buildOnboardingSystemPrompt,
  parseOnboardingReply,
  type OnboardingBookBrief,
  type OnboardingChatMessage,
} from "@/lib/book/onboardingBrief";

export const maxDuration = 60;

/**
 * POST /api/onboarding-chat
 *
 * Démarrage conversationnel (façon Claude) pour concevoir un livre en 1–2 échanges.
 * Gratuit (sans barrière de pièces à l'idéation) afin de maximiser la conversion
 * des nouveaux visiteurs venus de TikTok jusqu'à la création du projet.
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

    const rateLimit = await checkRateLimit(`onboarding_chat_${user.id}`, 20, 60 * 1000);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "Trop de messages envoyés en peu de temps. Patientez quelques secondes." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const currentBrief = (body?.currentBrief && typeof body.currentBrief === "object"
      ? body.currentBrief
      : null) as Partial<OnboardingBookBrief> | null;

    const messages: OnboardingChatMessage[] = rawMessages
      .filter(
        (m: unknown): m is { role: string; content: string } =>
          !!m &&
          typeof m === "object" &&
          typeof (m as { content?: unknown }).content === "string" &&
          (m as { content: string }).content.trim().length > 0
      )
      .slice(-12)
      .map((m: { role: string; content: string }) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content.trim().slice(0, 2000),
      }));

    if (messages.length === 0) {
      return NextResponse.json(
        { error: "Décrivez simplement votre idée de livre pour démarrer." },
        { status: 400 }
      );
    }

    const transcript = messages
      .map((m) => `${m.role === "user" ? "Auteur" : "Iris"} : ${m.content}`)
      .join("\n\n");

    const briefContext = currentBrief?.title
      ? `\n\nFICHE ACTUELLE EN COURS D'AFFINAGE :\n${JSON.stringify(currentBrief, null, 2)}`
      : "";

    const prompt = `${transcript}${briefContext}\n\nRéponds maintenant en tant qu'Iris (suis strictement les consignes du système et inclus le bloc <iris-brief> dès que le sujet est clair).`;

    const result = await generateWithFallback({
      preferred: DEFAULT_WRITING_MODEL,
      system: buildOnboardingSystemPrompt(),
      prompt,
      maxOutputTokens: 1400,
    });

    const parsed = parseOnboardingReply(result.text);

    return NextResponse.json({
      reply:
        parsed.reply ||
        (parsed.brief
          ? `Super ! J'ai préparé la fiche de ton livre « ${parsed.brief.title} » à droite. Tu peux l'ajuster ici ou cliquer sur « Lancer ce livre » pour démarrer immédiatement.`
          : "Raconte-moi en une phrase le sujet de ton livre et à qui il s'adresse, et je te prépare une fiche complète !"),
      brief: parsed.brief,
      modelUsed: result.modelUsed,
    });
  } catch (error) {
    console.error("[onboarding-chat] Erreur:", error);
    return NextResponse.json(
      { error: "Iris n'a pas pu répondre pour le moment. Réessayez ou choisissez un modèle prêt à l'emploi." },
      { status: 500 }
    );
  }
}
