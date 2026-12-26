"use client";

import { useState, useRef, useEffect } from "react";
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  ArrowRight,
  BookOpen,
  SlidersHorizontal,
  CheckCircle2,
  Users,
  Layers,
} from "lucide-react";
import { useSpeechToText } from "@/hooks/useSpeechToText";
import type { OnboardingBookBrief, OnboardingChatMessage } from "@/lib/book/onboardingBrief";

interface ConversationalOnboardingProps {
  isLaunching: boolean;
  onLaunchBrief: (brief: OnboardingBookBrief) => void;
  onEditInWizard: (brief: OnboardingBookBrief) => void;
}

const STARTER_PROMPTS = [
  "Je veux créer un guide pratique pour vendre tous les jours sur WhatsApp et TikTok en Afrique",
  "Un ebook pour apprendre à gagner sa vie avec des services en ligne depuis son téléphone",
  "Un guide concret pour épargner et investir même avec un petit salaire en FCFA",
  "Un roman africain captivant sur un jeune entrepreneur parti de zéro",
];

const INITIAL_ASSISTANT_MESSAGE: OnboardingChatMessage = {
  role: "assistant",
  content:
    "Salut ! Dis-moi en une phrase (ou au micro) le livre que tu veux écrire — sujet, public ou objectif — et je prépare immédiatement ton titre, ton angle vendeur et ton plan complet à droite.",
};

export default function ConversationalOnboarding({
  isLaunching,
  onLaunchBrief,
  onEditInWizard,
}: ConversationalOnboardingProps) {
  const [messages, setMessages] = useState<OnboardingChatMessage[]>([INITIAL_ASSISTANT_MESSAGE]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [brief, setBrief] = useState<OnboardingBookBrief | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const {
    isListening,
    isSupported: isSpeechSupported,
    interimTranscript,
    toggle: toggleListening,
  } = useSpeechToText((finalText) => {
    setInput((prev) => prev + (prev && !prev.endsWith(" ") ? " " : "") + finalText);
  });

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || isSending) return;

    setError("");
    const userMsg: OnboardingChatMessage = { role: "user", content };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) setInput("");
    setIsSending(true);

    try {
      // On n'envoie pas le message d'accueil statique au modèle
      const apiMessages = nextHistory.slice(1);
      const res = await fetch("/api/onboarding-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: apiMessages,
          currentBrief: brief,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Iris n'a pas pu répondre. Réessayez.");
      }

      if (data.brief) {
        setBrief(data.brief as OnboardingBookBrief);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            data.reply ||
            "J'ai mis à jour ta fiche de livre à droite. Dis-moi si tu veux ajuster un détail ou lance directement le projet !",
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de connexion.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-0">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* GAUCHE : CONVERSATION AVEC IRIS */}
        <div className="lg:col-span-7 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200/80 dark:border-neutral-800 shadow-sm flex flex-col overflow-hidden min-h-[520px] max-h-[680px]">
          <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#FDF3F1] border border-[#F4C5BC]/70 flex items-center justify-center text-[#C84B31]">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-heading font-bold text-sm text-neutral-900 dark:text-neutral-100">
                  Idéation Express avec Iris
                </h2>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Gratuit · Décrivez votre idée, Iris bâtit votre fiche en direct
                </p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
              Live
            </span>
          </div>

          {/* Fil des messages */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-[#C84B31] text-white rounded-br-sm"
                      : "bg-neutral-100/90 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 rounded-bl-sm"
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}

            {/* Suggestions de départ (affichées tant que l'utilisateur n'a pas encore parlé) */}
            {messages.length === 1 && (
              <div className="pt-2 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                  Idées rapides à tester en 1 clic :
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="text-left text-xs text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-800/50 hover:bg-[#FDF3F1] dark:hover:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700 hover:border-[#F4C5BC] rounded-xl p-3 transition-all cursor-pointer leading-snug"
                    >
                      « {prompt} »
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isSending && (
              <div className="flex justify-start">
                <div className="bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 rounded-2xl rounded-bl-sm px-4 py-3 text-xs flex items-center gap-2">
                  <span className="material-symbols-outlined text-base animate-spin text-[#C84B31]">
                    progress_activity
                  </span>
                  <span>Iris structure votre livre…</span>
                </div>
              </div>
            )}

            {error && (
              <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Barre de saisie */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3.5 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/80"
          >
            {isListening && (
              <p className="text-[11px] text-[#C84B31] font-medium mb-1.5 px-1 italic">
                {interimTranscript ? `« ${interimTranscript} »` : "Parlez, j'écoute…"}
              </p>
            )}
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={
                  brief
                    ? "Ajuster le titre, le public, le nombre de pages…"
                    : "Ex : Je veux écrire un guide pratique sur…"
                }
                className="flex-1 bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-700 rounded-2xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30 focus:border-[#C84B31] resize-none"
              />
              {isSpeechSupported && (
                <button
                  type="button"
                  onClick={toggleListening}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                    isListening
                      ? "bg-red-500 text-white animate-pulse"
                      : "bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-[#C84B31]"
                  }`}
                  title={isListening ? "Arrêter la dictée" : "Dicter votre idée"}
                >
                  {isListening ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                </button>
              )}
              <button
                type="submit"
                disabled={!input.trim() || isSending}
                className="w-10 h-10 rounded-xl bg-[#C84B31] hover:bg-[#B83E26] text-white flex items-center justify-center transition-all shrink-0 cursor-pointer disabled:opacity-50"
                title="Envoyer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>

        {/* DROITE : ARTEFACT LIVE — FICHE DU LIVRE */}
        <div className="lg:col-span-5 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200/80 dark:border-neutral-800 shadow-sm p-5 flex flex-col justify-between min-h-[420px]">
          {!brief ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-10 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#FDF3F1] border border-[#F4C5BC]/70 flex items-center justify-center text-[#C84B31]">
                <BookOpen className="w-6 h-6" />
              </div>
              <h3 className="font-heading font-bold text-base text-neutral-900 dark:text-neutral-100">
                Votre fiche de livre apparaîtra ici
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-xs leading-relaxed">
                Décrivez votre idée en 1 phrase à gauche (ou cliquez sur une suggestion). Iris génère instantanément le titre, le public cible, les consignes et le plan des chapitres.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-4 overflow-y-auto max-h-[520px] pr-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800 px-2.5 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Fiche prête
                  </span>
                  <span className="text-[11px] font-semibold text-neutral-500">
                    {brief.length}
                  </span>
                </div>

                <div>
                  <h3 className="font-heading font-extrabold text-lg text-neutral-900 dark:text-neutral-100 leading-snug">
                    {brief.title}
                  </h3>
                  {brief.subtitle && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
                      {brief.subtitle}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className="px-2.5 py-1 rounded-lg bg-[#FDF3F1] text-[#C84B31]">
                    {brief.category}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                    {brief.tone}
                  </span>
                </div>

                {brief.audience && (
                  <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-800 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                      <Users className="w-3.5 h-3.5 text-[#C84B31]" />
                      <span>Public cible</span>
                    </div>
                    <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                      {brief.audience}
                    </p>
                  </div>
                )}

                {brief.synopsis && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                      Promesse &amp; Synopsis
                    </p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      {brief.synopsis}
                    </p>
                  </div>
                )}

                {brief.suggestedChapters.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                      <Layers className="w-3.5 h-3.5 text-[#C84B31]" />
                      <span>Plan envisagé ({brief.suggestedChapters.length} chapitres)</span>
                    </div>
                    <ol className="space-y-1 pl-4 list-decimal text-xs text-neutral-700 dark:text-neutral-300">
                      {brief.suggestedChapters.map((ch, idx) => (
                        <li key={idx} className="leading-snug">
                          {ch}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              <div className="pt-4 mt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
                <button
                  type="button"
                  disabled={isLaunching}
                  onClick={() => onLaunchBrief(brief)}
                  className="w-full bg-[#C84B31] hover:bg-[#B83E26] text-white font-bold text-sm py-3 px-4 rounded-xl shadow-sm hover:shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isLaunching ? (
                    <>
                      <span className="material-symbols-outlined text-base animate-spin">
                        progress_activity
                      </span>
                      <span>Ouverture d&apos;Iris Studio…</span>
                    </>
                  ) : (
                    <>
                      <span>Lancer ce livre dans Iris Studio</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isLaunching}
                  onClick={() => onEditInWizard(brief)}
                  className="w-full py-2.5 px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Affiner dans l&apos;assistant 4 étapes</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
