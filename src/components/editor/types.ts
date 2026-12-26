import type React from "react";
import { Editor } from "@tiptap/react";

export interface EditorSelection {
  text: string;
  from: number;
  to: number;
}

export interface RichManuscriptEditorHandle {
  getEditor: () => Editor | null;
  getContent: () => string;
  setContent: (content: string) => void;
  insertContent: (content: string) => void;
  replaceContent: (content: string) => void;
  /** Replace a specific range (from/to) with new HTML/text — used for targeted selection edits. */
  replaceRange: (from: number, to: number, content: string) => void;
  /** Current selection text and range, or null if nothing is selected. */
  getSelection: () => EditorSelection | null;
  /** Scroll smoothly to a text snippet in the live editor and flash a highlight pulse. */
  scrollToText: (snippet: string) => boolean;
  focus: () => void;
}

export interface RichManuscriptEditorProps {
  initialContent?: string;
  chapterTitle?: string;
  onTitleChange?: (newTitle: string) => void;
  onContentChange?: (newContent: string) => void;
  onWordCountChange?: (count: number) => void;
  onContinueWithAi?: () => void;
  onGenerateFullChapter?: () => void;
  onContextualAiAction?: (actionType: string, selectedText: string, customInstruction?: string) => Promise<string>;
  /** Send the current selection (text + range) up to the chat panel for a free-form edit. */
  onSendSelectionToChat?: (selection: EditorSelection) => void;
  isGenerating?: boolean;
  /** Optional label shown on the generation animation (e.g. "Iris réécrit votre livre"). */
  generationLabel?: string;
  /** Real progress (current/total chapters) shown as a determinate bar during batch generation. */
  generationProgress?: { current: number; total: number } | null;
  /** When provided, shows a Stop button on the generation overlay. */
  onStopGeneration?: () => void;
  onFileSelected?: (file: File) => void;
  /** Contenu affiché au-dessus du document (hors texte, jamais enregistré) :
   * emplacement de couverture, bandeau d'explication du sommaire… */
  canvasHeader?: React.ReactNode;
  /** "outline" : le document est le SOMMAIRE (plan) — rendu en fiche de travail,
   * visuellement distinct des pages du livre. */
  documentVariant?: "book" | "outline";
  /** Catégorie du livre : sert à afficher, dans l'éditeur, la MÊME palette
   * typographique que l'export (aperçu WYSIWYG). */
  category?: string;
}

export type PageFormatType = "A4" | "A5";
