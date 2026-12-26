"use client";

import React, { useState, useRef, useEffect, forwardRef, useImperativeHandle, useCallback } from "react";
import { useEditor, EditorContent, Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';

import {
  FONT_CATEGORY_ORDER,
  fontsByCategory,
  googleFontsImportUrl,
  cssFamilyForPdfKey,
} from '@/lib/export/fontRegistry';
import { bookFontPairing } from '@/lib/ai/book-style';

const FONTS_BY_CATEGORY = fontsByCategory();
const GOOGLE_FONTS_IMPORT = googleFontsImportUrl();

import { ConvertKit } from '@tiptap-pro/extension-convert-kit';
import { TableKit } from '@tiptap-pro/extension-pages-tablekit';
import { Pages } from '@tiptap-pro/extension-pages';

import { LineHeight } from './editor/LineHeightExtension';
import { ResizableImage } from './editor/ResizableImageExtension';
import { Callout, CalloutType } from './editor/CalloutExtension';
import { KeyFigure } from './editor/KeyFigureExtension';
import {
  FileUp,
  FilePlus,
  Image as ImageIcon,
  Table as TableIcon,
  Info,
  AlertTriangle,
  Lightbulb,
  Sparkles,
  Binary,
  Quote,
  Type,
  Link2,
  Minus,
  Sparkle,
  MoreHorizontal,
} from "lucide-react";
import { PullQuote } from './editor/PullQuoteExtension';
import { DropCap } from './editor/DropCapExtension';
import { SectionDivider, DividerStyle } from './editor/SectionDividerExtension';
import { StoryPage } from './editor/StoryPageExtension';
import { RichManuscriptEditorHandle, RichManuscriptEditorProps, PageFormatType } from './editor/types';
import { AnimatePresence } from 'framer-motion';
import EditorGenerationOverlay from './EditorGenerationOverlay';

export type { RichManuscriptEditorHandle, RichManuscriptEditorProps };

/**
 * Signature compacte de l'état de formatage affiché par la barre d'outils.
 * Sert à ne déclencher un re-rendu React que lorsque l'un de ces états change
 * vraiment — taper du texte sans changer de style ne re-rend donc plus rien.
 */
function toolbarSignature(editor: Editor): string {
  return [
    editor.isActive('bold') ? 'b' : '',
    editor.isActive('italic') ? 'i' : '',
    editor.isActive('underline') ? 'u' : '',
    editor.isActive('strike') ? 's' : '',
    editor.isActive('bulletList') ? 'ul' : '',
    editor.isActive('orderedList') ? 'ol' : '',
    editor.isActive('blockquote') ? 'bq' : '',
    editor.isActive('heading', { level: 1 }) ? 'h1' : '',
    editor.isActive('heading', { level: 2 }) ? 'h2' : '',
    editor.isActive('heading', { level: 3 }) ? 'h3' : '',
    editor.state.selection.empty ? '' : 'sel',
    editor.can().undo() ? 'z' : '',
    editor.can().redo() ? 'y' : '',
  ].join('|');
}

/** Échappe une chaîne destinée à être injectée dans du HTML brut. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const RichManuscriptEditor = forwardRef<RichManuscriptEditorHandle, RichManuscriptEditorProps>(
  function RichManuscriptEditor(
    {
      initialContent = "",
      chapterTitle = "Chapitre 1",
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      onTitleChange,
      onContentChange,
      onWordCountChange,
      onContinueWithAi,
      onContextualAiAction,
      onSendSelectionToChat,
      isGenerating = false,
      generationLabel,
      generationProgress,
      onStopGeneration,
      onFileSelected,
      category,
      canvasHeader,
      documentVariant = "book",
    },
    ref
  ) {
  // Palette typographique de l'export, appliquée à l'aperçu (WYSIWYG) : l'auteur
  // voit dans l'éditeur les mêmes polices corps/titres que dans le PDF final.
  const { body: bodyPdfKey, display: displayPdfKey } = bookFontPairing(category);
  const bookBodyFont = cssFamilyForPdfKey(bodyPdfKey);
  const bookDisplayFont = cssFamilyForPdfKey(displayPdfKey);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  // Zoom initial calculé à l'initialisation de l'état (et non dans un effet) :
  // la page s'affiche directement à la bonne échelle sur mobile, sans le
  // « saut » visuel d'un premier rendu à 100 % suivi d'une réduction.
  const [zoomLevel, setZoomLevel] = useState(() => {
    if (typeof window === "undefined") return 100;
    if (window.innerWidth < 640) return 50;
    if (window.innerWidth < 1024) return 75;
    return 100;
  });
  const [pageFormat, setPageFormat] = useState<PageFormatType>("A4");
  const [showRuler, setShowRuler] = useState(true);
  const [pageCount, setPageCount] = useState(1);
  const [wordCount, setWordCount] = useState(0);
  const [, forceUpdate] = useState(0);
  const toolbarSignatureRef = useRef<string>("");
  /** Hauteur réelle (non mise à l'échelle) du manuscrit, pour compenser le zoom. */
  const [contentHeight, setContentHeight] = useState(0);

  // Modals & Inserters
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [imageModalTab, setImageModalTab] = useState<"ai" | "upload">("ai");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const [aiIlluPrompt, setAiIlluPrompt] = useState("");
  const [aiIlluStyle, setAiIlluStyle] = useState<"editorial" | "diagram" | "photo" | "watercolor">("editorial");
  const [aiIlluRatio, setAiIlluRatio] = useState<"16:9" | "4:3" | "1:1">("16:9");
  const [isGeneratingIllu, setIsGeneratingIllu] = useState(false);
  const [aiIlluPreview, setAiIlluPreview] = useState<string | null>(null);
  const [aiIlluError, setAiIlluError] = useState<string | null>(null);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkTextInput, setLinkTextInput] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  // Inline free-form AI instruction on a selection (Option B)
  const [showInlineAi, setShowInlineAi] = useState(false);
  const [inlineInstruction, setInlineInstruction] = useState("");
  const pendingSelRef = useRef<{ from: number; to: number; text: string } | null>(null);
  // Grid picker for table insertion (hover to choose rows × cols)
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [tableHover, setTableHover] = useState<{ rows: number; cols: number }>({ rows: 0, cols: 0 });

  const menuRef = useRef<HTMLDivElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const tablePickerBtnRef = useRef<HTMLDivElement>(null);
  const [tablePickerPos, setTablePickerPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  // Initialize Tiptap Pro Pages Editor
  const editor = useEditor({
    // Les extensions de base (paragraphes, titres, gras, listes, liens,
    // couleurs, polices, tailles, alignement, annuler/rétablir…) viennent TOUTES
    // de ConvertKit. Elles étaient auparavant AUSSI importées une par une ici :
    // chaque nom était enregistré deux fois (avertissement « Duplicate extension
    // names » de Tiptap), plugins et raccourcis tournaient en double, et la
    // dernière copie l'emportait en silence — c'est ainsi que le menu
    // « Interligne » appelait le `setLineHeight` de ConvertKit (style posé sur
    // le texte) au lieu du nôtre (posé sur le paragraphe, lu par la barre
    // d'outils), et restait sans effet visible.
    extensions: [
      Callout,
      KeyFigure,
      PullQuote,
      DropCap,
      SectionDivider,
      StoryPage,
      ResizableImage,
      LineHeight,
      ConvertKit.configure({
        table: false, // Handled by TableKit
        image: false, // ResizableImage (poignées, rognage, alignement)
        link: { openOnClick: true, HTMLAttributes: { class: 'text-secondary underline cursor-pointer' } },
        highlight: { multicolor: true },
        textAlign: { types: ['heading', 'paragraph'] },
        // Interligne au niveau du PARAGRAPHE (LineHeight ci-dessus) : c'est ce
        // que lit la barre d'outils et ce que reprend l'export.
        textStyleKit: { lineHeight: false },
      }),
      TableKit,
      Pages.configure({
        pageFormat: 'A4',
        // Aucune marque de fabrique dans l'en-tête : le manuscrit appartient à
        // l'auteur, l'aperçu doit être identique au livre imprimé.
        header: '',
        footer: `<span style="font-size: 10px; font-weight: bold; color: #9ca3af;">Page {page} sur {total}</span>`,
      }),
    ],
    content: initialContent || "",
    onUpdate: ({ editor }) => {
      const text = editor.getText();
      const words = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
      setWordCount(words);
      if (onWordCountChange) onWordCountChange(words);
      if (onContentChange) onContentChange(editor.getHTML());

      const count = (editor.storage.pages as any)?.getPageCount?.() || 1;
      setPageCount(count);
    },
    // PERFORMANCE : on ne re-rend PAS la barre d'outils à chaque transaction.
    // Tiptap émet une transaction par frappe, par déplacement de curseur et par
    // recalcul de pagination ; un `forceUpdate` inconditionnel re-rendait donc
    // l'intégralité de la barre d'outils (des dizaines de boutons, chacun
    // interrogeant `editor.isActive(...)`) plusieurs fois par caractère tapé.
    // C'est la principale cause de la saisie saccadée, surtout sur mobile.
    // On ne re-rend que lorsque l'état de FORMATAGE visible change réellement.
    onTransaction: ({ editor }) => {
      const signature = toolbarSignature(editor);
      if (signature !== toolbarSignatureRef.current) {
        toolbarSignatureRef.current = signature;
        forceUpdate(n => n + 1);
      }
    },
  });

  // Expose Imperative Handle
  useImperativeHandle(ref, () => ({
    getEditor: () => editor,
    getContent: () => {
      return editor ? editor.getHTML() : "";
    },
    setContent: (content: string) => {
      if (editor) {
        editor.commands.setContent(content, { emitUpdate: false });
      }
    },
    insertContent: (content: string) => {
      if (editor) {
        editor.chain().focus().insertContent(content).run();
      }
    },
    replaceContent: (newContent: string) => {
      if (editor) {
        editor.chain().focus().setContent(newContent).run();
      }
    },
    replaceRange: (from: number, to: number, newContent: string) => {
      if (editor) {
        const size = editor.state.doc.content.size;
        const safeFrom = Math.max(0, Math.min(from, size));
        const safeTo = Math.max(safeFrom, Math.min(to, size));
        editor.chain().focus().insertContentAt({ from: safeFrom, to: safeTo }, newContent).run();
      }
    },
    getSelection: () => {
      if (!editor) return null;
      const { from, to } = editor.state.selection;
      if (from === to) return null;
      const text = editor.state.doc.textBetween(from, to, " ");
      if (!text.trim()) return null;
      return { text, from, to };
    },
    scrollToText: (snippet: string) => {
      if (!editor) return false;
      const clean = (snippet || "")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
      if (!clean) return false;
      const probe = clean.slice(0, 60);
      const shortProbe = clean.split(" ").slice(0, 5).join(" ");
      const root = editor.view.dom;
      const candidates = Array.from(root.querySelectorAll("h1, h2, h3, p, li, blockquote, div.callout"));
      const match =
        candidates.find((el) => (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase().includes(probe)) ||
        (shortProbe.length >= 4
          ? candidates.find((el) => (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase().includes(shortProbe))
          : undefined);
      if (!match) return false;
      match.scrollIntoView({ behavior: "smooth", block: "center" });
      match.classList.remove("iris-live-edit-flash");
      void (match as HTMLElement).offsetWidth;
      match.classList.add("iris-live-edit-flash");
      setTimeout(() => match.classList.remove("iris-live-edit-flash"), 3200);
      return true;
    },
    focus: () => {
      if (editor) {
        editor.commands.focus();
      }
    },
  }), [editor]);

  // Sync initialContent when active chapter changes
  useEffect(() => {
    if (!editor) return;
    const nextContent = initialContent ?? "";
    if (nextContent !== editor.getHTML()) {
      editor.commands.setContent(nextContent, { emitUpdate: false });
    }
  }, [initialContent, editor]);

  // Compteurs mots/pages : recalculés à la CRÉATION de l'éditeur et à chaque
  // changement de chapitre uniquement. Pendant la frappe, `onUpdate` s'en
  // charge déjà.
  //
  // PERFORMANCE : la version précédente utilisait `[editor?.getText()]` comme
  // tableau de dépendances. Une dépendance est évaluée à CHAQUE rendu React —
  // `getText()` sérialise donc tout le document à chaque rendu, y compris ceux
  // provoqués par un simple survol de bouton. Sur un chapitre long, ce seul
  // appel dominait le coût de la frappe.
  useEffect(() => {
    if (!editor) return;
    const text = editor.getText();
    const words = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
    setWordCount(words);

    const count = (editor.storage.pages as any)?.getPageCount?.() || 1;
    setPageCount(count);
  }, [editor, initialContent]);

  // Mesure de la hauteur réelle du manuscrit, pour que l'enveloppe de zoom
  // réserve exactement la place occupée après mise à l'échelle (voir le
  // commentaire sur l'enveloppe, plus bas dans le rendu).
  useEffect(() => {
    const node = editorContainerRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      // `offsetHeight` est la hauteur de mise en page, non affectée par le
      // `transform: scale()` — c'est exactement ce qu'on veut mesurer.
      setContentHeight(node.offsetHeight);
    });
    observer.observe(node);
    setContentHeight(node.offsetHeight);

    return () => observer.disconnect();
  }, [editor]);

  // En-tête de page : uniquement le titre du chapitre (aucune marque de
  // fabrique). Le titre est échappé car il est injecté en HTML brut.
  useEffect(() => {
    if (!editor) return;
    if ((editor.commands as any).setHeader) {
      (editor.commands as any).setHeader(
        `<div style="display: flex; justify-content: flex-end; width: 100%; font-size: 10px; font-weight: bold; color: #9ca3af;"><span>${escapeHtml(chapterTitle || "Chapitre")}</span></div>`
      );
    }
  }, [editor, chapterTitle]);

  // Close Top Dropdown Menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as globalThis.Node)) {
        setActiveMenu(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleImportButtonClick = () => {
    importInputRef.current?.click();
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onFileSelected) {
      onFileSelected(file);
    }
    e.target.value = "";
  };

  const handleAddNewPage = () => {
    if (!editor) return;
    if ((editor.commands as any).insertPageBreak) {
      (editor.commands as any).insertPageBreak();
    } else if ((editor.commands as any).setPageBreak) {
      (editor.commands as any).setPageBreak();
    } else {
      editor.chain().focus().insertContent('<hr data-page-break>').run();
    }
  };

  const handlePageFormatChange = (newFormat: PageFormatType) => {
    setPageFormat(newFormat);
    if (editor && (editor.commands as any).setPageFormat) {
      (editor.commands as any).setPageFormat(newFormat);
    }
  };

  const handleContextualAction = async (actionType: string) => {
    if (!editor || !onContextualAiAction) return;
    const { from, to } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(from, to, ' ');
    if (!selectedText) return;

    setIsAiLoading(true);
    try {
      const newText = await onContextualAiAction(actionType, selectedText);
      if (newText) {
        editor.chain().focus().insertContent(newText).run();
      }
    } catch (err) {
      console.error(err);
      alert("Erreur lors de l'action IA.");
    } finally {
      setIsAiLoading(false);
    }
  };

  // Option B — open the inline instruction field, capturing the selection now
  // (so it survives the input focus stealing the visual selection).
  const openInlineAi = () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const text = editor.state.doc.textBetween(from, to, " ");
    if (!text.trim()) return;
    pendingSelRef.current = { from, to, text };
    setInlineInstruction("");
    setShowInlineAi(true);
  };

  const handleCustomInlineAction = async () => {
    const sel = pendingSelRef.current;
    if (!editor || !onContextualAiAction || !inlineInstruction.trim() || !sel) return;

    setIsAiLoading(true);
    try {
      const newText = await onContextualAiAction("custom", sel.text, inlineInstruction.trim());
      if (newText) {
        const size = editor.state.doc.content.size;
        const from = Math.max(0, Math.min(sel.from, size));
        const to = Math.max(from, Math.min(sel.to, size));
        editor.chain().focus().insertContentAt({ from, to }, newText).run();
      }
    } catch (err) {
      console.error(err);
      const detail = err instanceof Error && err.message ? err.message : "erreur inconnue";
      alert(`Erreur lors de l'action IA : ${detail}`);
    } finally {
      setIsAiLoading(false);
      setInlineInstruction("");
      setShowInlineAi(false);
      pendingSelRef.current = null;
    }
  };

  // Option A — hand the current selection to the chat panel
  const handleSendToChat = () => {
    if (!editor || !onSendSelectionToChat) return;
    const { from, to } = editor.state.selection;
    const text = editor.state.doc.textBetween(from, to, " ");
    if (!text.trim()) return;
    onSendSelectionToChat({ text, from, to });
  };

  const handleInsertCallout = (type: CalloutType) => {
    if (!editor) return;
    (editor.chain().focus() as any).insertCallout(type).run();
    setActiveMenu(null);
  };

  const handleInsertKeyFigure = () => {
    if (!editor) return;
    (editor.chain().focus() as any).insertKeyFigure().run();
    setActiveMenu(null);
  };

  const handleInsertPullQuote = () => {
    if (!editor) return;
    (editor.chain().focus() as any).insertPullQuote().run();
    setActiveMenu(null);
  };

  const handleInsertDropCap = () => {
    if (!editor) return;
    (editor.chain().focus() as any).insertDropCap().run();
    setActiveMenu(null);
  };

  const handleInsertSectionDivider = (style: DividerStyle = "ornament") => {
    if (!editor) return;
    (editor.chain().focus() as any).insertSectionDivider(style).run();
    setActiveMenu(null);
  };

  const handleInsertTable = (rows = 3, cols = 3) => {
    if (!editor) return;
    const r = Math.max(1, rows);
    const c = Math.max(1, cols);
    if ((editor.commands as any).insertTable) {
      (editor.commands as any).insertTable({ rows: r, cols: c, withHeaderRow: true });
    } else {
      const th = Array.from({ length: c }, (_, i) =>
        `<th style="border: 1px solid #d1d5db; padding: 10px 14px; text-align: left; font-weight: bold;">En-tête ${i + 1}</th>`
      ).join("");
      const bodyRows = Array.from({ length: Math.max(0, r - 1) }, () =>
        `<tr>${Array.from({ length: c }, () => `<td style="border: 1px solid #d1d5db; padding: 10px 14px;"></td>`).join("")}</tr>`
      ).join("");
      const tableHTML = `<table style="width: 100%; border-collapse: collapse; margin: 20px 0; border: 1px solid #d1d5db;"><thead><tr style="background-color: #f3f4f6;">${th}</tr></thead><tbody>${bodyRows}</tbody></table><p><br></p>`;
      editor.chain().focus().insertContent(tableHTML).run();
    }
    setShowTablePicker(false);
    setTableHover({ rows: 0, cols: 0 });
    setActiveMenu(null);
  };

  const handleInsertLinkSubmit = () => {
    if (!editor || !linkUrlInput) return;
    if (linkTextInput) {
      // Texte et URL échappés : un « < » ou un guillemet saisi cassait le HTML
      // inséré (lien tronqué, balises parasites dans le manuscrit).
      editor.chain().focus().insertContent(`<a href="${escapeHtml(linkUrlInput)}">${escapeHtml(linkTextInput)}</a>`).run();
    } else {
      editor.chain().focus().setLink({ href: linkUrlInput }).run();
    }
    setIsLinkModalOpen(false);
    setLinkUrlInput("");
    setLinkTextInput("");
  };

  const insertImageIntoDOM = (src: string) => {
    const url = src.trim();
    if (editor && url) {
      // Image + paragraphe vide juste après, curseur placé dans ce paragraphe.
      // Avec `setImage` seul, l'image restait SÉLECTIONNÉE après l'insertion :
      // la frappe suivante la remplaçait (l'image « disparaissait »), et en fin
      // de chapitre il n'existait aucune ligne sous l'image où continuer à
      // écrire.
      editor
        .chain()
        .focus()
        .insertContent([
          { type: 'image', attrs: { src: url } },
          { type: 'paragraph' },
        ])
        .run();
    }
    setIsImageModalOpen(false);
    setImageUrlInput("");
    setImageUploadError(null);
  };

  /**
   * Redimensionne côté client avant l'envoi : une photo de téléphone (4000px,
   * plusieurs Mo) n'a aucune raison de peser autant dans un manuscrit lu en
   * A4. On la ramène à une largeur d'affichage raisonnable et on la
   * réencode en JPEG (sauf PNG/GIF, gardés pour la transparence/l'animation).
   */
  const resizeImageForUpload = async (file: File): Promise<Blob> => {
    if (file.type === "image/gif") return file;
    try {
      const bitmap = await createImageBitmap(file);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(bitmap, 0, 0, w, h);
      const outType = file.type === "image/png" ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outType, 0.85));
      return blob || file;
    } catch {
      // Redimensionnement indisponible (navigateur ancien, image corrompue) :
      // on envoie le fichier original plutôt que de bloquer l'insertion.
      return file;
    }
  };

  const handleGenerateAiIllustration = async () => {
    if (!aiIlluPrompt.trim() || isGeneratingIllu) return;
    setIsGeneratingIllu(true);
    setAiIlluError(null);
    setAiIlluPreview(null);
    try {
      const res = await fetch("/api/generate-illustration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: aiIlluPrompt.trim(),
          style: aiIlluStyle,
          aspectRatio: aiIlluRatio,
          bookContext: `${chapterTitle} (${category || "Livre"})`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || "Impossible de générer cette illustration.");
      }
      setAiIlluPreview(data.url);
    } catch (err) {
      setAiIlluError(err instanceof Error ? err.message : "Erreur lors de la génération.");
    } finally {
      setIsGeneratingIllu(false);
    }
  };

  const handleLocalFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImageUploadError(null);
    setIsUploadingImage(true);
    try {
      const optimized = await resizeImageForUpload(file);
      const ext = optimized.type === "image/png" ? "png" : optimized.type === "image/gif" ? "gif" : "jpg";
      const form = new FormData();
      form.append("file", optimized, `image.${ext}`);
      const res = await fetch("/api/upload-image", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Échec de l'envoi de l'image.");
      }
      insertImageIntoDOM(data.url);
    } catch (err) {
      setImageUploadError(err instanceof Error ? err.message : "Échec de l'envoi de l'image.");
    } finally {
      setIsUploadingImage(false);
    }
  };

  const getFontSize = () => {
    if (!editor) return 16;
    const fs = editor.getAttributes('textStyle').fontSize;
    if (!fs) return 16;
    const parsed = parseInt(String(fs).replace('px', ''), 10);
    return isNaN(parsed) ? 16 : parsed;
  };

  const getLineHeight = () => {
    if (!editor) return 'default';
    const p = editor.getAttributes('paragraph').lineHeight;
    const h = editor.getAttributes('heading').lineHeight;
    return p || h || 'default';
  };

  if (!editor) {
    return null;
  }

  return (
    <div
      className="relative flex-1 flex flex-col h-full bg-[#F9FAFB] overflow-hidden min-w-0 font-body"
      style={{
        ["--book-body-font" as string]: `'${bookBodyFont}'`,
        ["--book-display-font" as string]: `'${bookDisplayFont}'`,
      } as React.CSSProperties}
    >
      {/* ================= 0. GENERATION / REWRITE ANIMATION OVERLAY ================= */}
      <AnimatePresence>
        {isGenerating && (
          <EditorGenerationOverlay
            label={generationLabel || "Iris écrit votre livre"}
            progress={generationProgress}
            onStop={onStopGeneration}
          />
        )}
      </AnimatePresence>

      {/* ================= 1. GOOGLE DOCS STYLE TOP MENU BAR ================= */}
      <div ref={menuRef} className="bg-white dark:bg-neutral-900 border-b border-neutral-200/80 dark:border-neutral-800 px-2 sm:px-6 py-1 sm:py-2 flex flex-wrap items-center gap-0.5 sm:gap-2 text-xs sm:text-sm font-semibold shrink-0 z-50 select-none">
        {[
          {
            id: "edition", label: "Édition", items: [
              { label: "Annuler (Ctrl+Z)", action: () => editor.chain().focus().undo().run() },
              { label: "Rétablir (Ctrl+Y)", action: () => editor.chain().focus().redo().run() },
              { label: "Tout sélectionner", action: () => editor.chain().focus().selectAll().run() },
              { label: "Effacer le formatage", action: () => editor.chain().focus().clearNodes().unsetAllMarks().run() }
            ]
          },
          {
            id: "affichage", label: "Affichage", items: [
              { label: "Format A4", action: () => handlePageFormatChange("A4") },
              { label: "Format A5", action: () => handlePageFormatChange("A5") },
              { label: "Zoom 75%", action: () => setZoomLevel(75) },
              { label: "Zoom 100%", action: () => setZoomLevel(100) },
              { label: "Zoom 125%", action: () => setZoomLevel(125) },
              { label: "Zoom 150%", action: () => setZoomLevel(150) },
              { label: "Afficher/Masquer la règle", action: () => setShowRuler(!showRuler) }
            ]
          },
          {
            id: "insertion", label: "Insertion", items: [
              { label: "Importer un manuscrit (.docx, .epub)", icon: <FileUp className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: handleImportButtonClick },
              { label: "Saut de page (Ctrl+Entrée)", icon: <FilePlus className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: handleAddNewPage },
              { label: "Image...", icon: <ImageIcon className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: () => setIsImageModalOpen(true) },
              { label: "Tableau (3 × 3)", icon: <TableIcon className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: () => handleInsertTable(3, 3) },
              { label: "Encadré Information", icon: <Info className="w-3.5 h-3.5 text-blue-500" />, action: () => handleInsertCallout("info") },
              { label: "Encadré Attention", icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />, action: () => handleInsertCallout("warning") },
              { label: "Encadré Conseil", icon: <Lightbulb className="w-3.5 h-3.5 text-emerald-500" />, action: () => handleInsertCallout("tip") },
              { label: "Encadré Exemple", icon: <Sparkles className="w-3.5 h-3.5 text-purple-500" />, action: () => handleInsertCallout("example") },
              { label: "Chiffre clé mis en valeur", icon: <Binary className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: handleInsertKeyFigure },
              { label: "Citation en exergue", icon: <Quote className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: handleInsertPullQuote },
              { label: "Lettrine éditoriale", icon: <Type className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: handleInsertDropCap },
              { label: "Séparateur étoiles", icon: <Sparkle className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: () => handleInsertSectionDivider("stars") },
              { label: "Séparateur ornement", icon: <Sparkles className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: () => handleInsertSectionDivider("ornament") },
              { label: "Séparateur ligne", icon: <Minus className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: () => handleInsertSectionDivider("line") },
              { label: "Séparateur points", icon: <MoreHorizontal className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: () => handleInsertSectionDivider("dots") },
              { label: "Lien hypertexte...", icon: <Link2 className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: () => setIsLinkModalOpen(true) },
              { label: "Ligne horizontale", icon: <Minus className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />, action: () => editor.chain().focus().setHorizontalRule().run() }
            ]
          }
        ].map((menu) => (
          <div key={menu.id} className="relative">
            <button
              onClick={() => setActiveMenu(activeMenu === menu.id ? null : menu.id)}
              className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-sm text-neutral-700 dark:text-neutral-300 font-medium hover:bg-neutral-100 dark:bg-neutral-800 transition-colors whitespace-nowrap ${activeMenu === menu.id ? "bg-neutral-100 dark:bg-neutral-800 font-bold text-neutral-900 dark:text-neutral-100" : ""}`}
            >
              {menu.label}
            </button>
            {activeMenu === menu.id && (
              <div className="absolute left-0 mt-1.5 w-64 bg-white dark:bg-neutral-900 rounded-xl shadow-xl border border-neutral-200 dark:border-neutral-800 py-1.5 z-50">
                {menu.items.map((subItem: any, idx) => (
                  <button 
                    key={idx} 
                    onClick={() => { subItem.action(); setActiveMenu(null); }} 
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:bg-neutral-800/50 hover:text-neutral-900 dark:text-neutral-100 transition-colors flex items-center gap-2.5"
                  >
                    {subItem.icon && <span className="shrink-0">{subItem.icon}</span>}
                    <span className="truncate">{subItem.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* ================= 2. RICH ICON TOOLBAR ================= */}
      <div className="h-11 sm:h-14 bg-[#EDF2F9]/80 border-b border-neutral-200/90 px-2 sm:px-6 flex items-center justify-between gap-2 overflow-x-auto shrink-0 z-40 select-none">
        <div className="flex items-center gap-1 sm:gap-1.5">
          {/* Undo / Redo */}
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-neutral-200/70 text-neutral-700 dark:text-neutral-300 disabled:opacity-40 flex items-center justify-center transition-colors" title="Annuler (Ctrl+Z)">
            <span className="material-symbols-outlined text-lg">undo</span>
          </button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-neutral-200/70 text-neutral-700 dark:text-neutral-300 disabled:opacity-40 flex items-center justify-center transition-colors" title="Rétablir (Ctrl+Y)">
            <span className="material-symbols-outlined text-lg">redo</span>
          </button>

          <div className="w-[1px] h-5 sm:h-6 bg-neutral-300 mx-0.5 sm:mx-1"></div>

          {/* Page Format & Zoom */}
          <select 
            value={pageFormat} 
            onChange={(e) => handlePageFormatChange(e.target.value as PageFormatType)} 
            className="bg-white dark:bg-neutral-900 border border-neutral-300 text-xs font-bold px-2 py-1.5 rounded-xl outline-none cursor-pointer shadow-2xs"
            title="Format de page"
          >
            <option value="A4">A4</option>
            <option value="A5">A5</option>
          </select>

          <select 
            value={zoomLevel} 
            onChange={(e) => setZoomLevel(Number(e.target.value))} 
            className="bg-white dark:bg-neutral-900 border border-neutral-300 text-xs font-bold px-2 py-1.5 rounded-xl outline-none cursor-pointer shadow-2xs"
            title="Zoom"
          >
            <option value={50}>50%</option>
            <option value={75}>75%</option>
            <option value={100}>100%</option>
            <option value={125}>125%</option>
            <option value={150}>150%</option>
            <option value={200}>200%</option>
          </select>

          {/* Block Type */}
          <select 
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'p') editor.chain().focus().setParagraph().run();
              else if (val.startsWith('h')) editor.chain().focus().toggleHeading({ level: parseInt(val.charAt(1), 10) as any }).run();
              else if (val === 'blockquote') editor.chain().focus().toggleBlockquote().run();
            }} 
            value={
              editor.isActive('heading', { level: 1 }) ? 'h1' :
              editor.isActive('heading', { level: 2 }) ? 'h2' :
              editor.isActive('heading', { level: 3 }) ? 'h3' :
              editor.isActive('blockquote') ? 'blockquote' : 'p'
            }
            className="bg-white dark:bg-neutral-900 border border-neutral-300 text-xs font-bold px-2.5 py-1.5 rounded-xl outline-none cursor-pointer max-w-[125px] shadow-2xs"
            title="Type de bloc"
          >
            <option value="p">Texte normal</option>
            <option value="h1">Titre 1</option>
            <option value="h2">Titre 2</option>
            <option value="h3">Titre 3</option>
            <option value="blockquote">Citation</option>
          </select>

          {/* 21 Google Book Fonts */}
          <select 
            onChange={(e) => {
              const val = e.target.value;
              if (val) {
                editor.chain().focus().setFontFamily(val).run();
              } else {
                editor.chain().focus().unsetFontFamily().run();
              }
            }} 
            value={editor.getAttributes('textStyle').fontFamily || ''}
            className="bg-white dark:bg-neutral-900 border border-neutral-300 text-xs font-bold px-2.5 py-1.5 rounded-xl outline-none cursor-pointer max-w-[145px] shadow-2xs"
            title="Police d'écriture"
          >
            {/* Bibliothèque complète — toutes ces polices sont embarquées en TTF
                et réellement rendues à l'export PDF (voir fontRegistry). */}
            <option value="">Police par défaut</option>
            {FONT_CATEGORY_ORDER.map((cat) => {
              const fonts = FONTS_BY_CATEGORY[cat];
              if (!fonts || fonts.length === 0) return null;
              return (
                <optgroup key={cat} label={`─── ${cat} ───`}>
                  {fonts.map((f) => (
                    <option key={f.pdf} value={f.css} style={{ fontFamily: f.css }}>
                      {f.label}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>

          {/* Font Size Stepper: − [16] + */}
          <div className="flex items-center gap-0 mx-1">
            <button
              onClick={() => {
                const current = getFontSize();
                const next = Math.max(8, current - 1);
                (editor.commands as any).setFontSize(`${next}px`);
              }}
              className="px-2 py-1.5 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-300 rounded-l-xl border border-neutral-300 text-xs font-bold transition-colors"
              title="Diminuer la taille de police"
            >
              −
            </button>
            <input
              type="number"
              min={8}
              max={144}
              value={getFontSize()}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (val >= 8 && val <= 144) {
                  (editor.commands as any).setFontSize(`${val}px`);
                }
              }}
              className="w-10 text-center text-xs font-bold py-1.5 border-y border-neutral-300 focus:outline-none focus:ring-1 focus:ring-secondary appearance-none bg-white dark:bg-neutral-900 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              title="Taille de police (px)"
            />
            <button
              onClick={() => {
                const current = getFontSize();
                const next = Math.min(144, current + 1);
                (editor.commands as any).setFontSize(`${next}px`);
              }}
              className="px-2 py-1.5 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-300 rounded-r-xl border border-neutral-300 text-xs font-bold transition-colors"
              title="Augmenter la taille de police"
            >
              +
            </button>
          </div>

          <div className="w-[1px] h-5 sm:h-6 bg-neutral-300 mx-0.5 sm:mx-1"></div>

          {/* Formatting */}
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBold().run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center font-black text-sm ${editor.isActive('bold') ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-900 dark:text-neutral-100'}`} title="Gras (Ctrl+B)">B</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleItalic().run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center italic font-serif text-sm ${editor.isActive('italic') ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-900 dark:text-neutral-100'}`} title="Italique (Ctrl+I)">I</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleUnderline().run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center underline text-sm ${editor.isActive('underline') ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-900 dark:text-neutral-100'}`} title="Souligné (Ctrl+U)">U</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleStrike().run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center line-through text-sm ${editor.isActive('strike') ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-900 dark:text-neutral-100'}`} title="Barré">S</button>

          {/* Colors */}
          <label className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-neutral-200/70 cursor-pointer flex items-center justify-center relative" title="Couleur du texte">
            <span className="material-symbols-outlined text-lg text-secondary">format_color_text</span>
            <input type="color" onChange={(e) => editor.chain().focus().setColor(e.target.value).run()} className="opacity-0 absolute w-0 h-0" />
          </label>
          <label className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-neutral-200/70 cursor-pointer flex items-center justify-center relative" title="Surlignage">
            <span className="material-symbols-outlined text-lg text-amber-500">ink_highlighter</span>
            <input type="color" onChange={(e) => editor.chain().focus().toggleHighlight({ color: e.target.value }).run()} className="opacity-0 absolute w-0 h-0" />
          </label>

          <div className="w-[1px] h-5 sm:h-6 bg-neutral-300 mx-0.5 sm:mx-1"></div>

          {/* Alignments */}
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setTextAlign('left').run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center ${editor.isActive({ textAlign: 'left' }) ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-700 dark:text-neutral-300'}`} title="Aligner à gauche"><span className="material-symbols-outlined text-lg">format_align_left</span></button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setTextAlign('center').run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center ${editor.isActive({ textAlign: 'center' }) ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-700 dark:text-neutral-300'}`} title="Centrer"><span className="material-symbols-outlined text-lg">format_align_center</span></button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setTextAlign('right').run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center ${editor.isActive({ textAlign: 'right' }) ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-700 dark:text-neutral-300'}`} title="Aligner à droite"><span className="material-symbols-outlined text-lg">format_align_right</span></button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setTextAlign('justify').run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center ${editor.isActive({ textAlign: 'justify' }) ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-700 dark:text-neutral-300'}`} title="Justifier"><span className="material-symbols-outlined text-lg">format_align_justify</span></button>

          <div className="w-[1px] h-5 sm:h-6 bg-neutral-300 mx-0.5 sm:mx-1"></div>

          {/* Line Height Selector */}
          <select
            value={getLineHeight()}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'default') {
                (editor.commands as any).unsetLineHeight();
              } else {
                (editor.commands as any).setLineHeight(val);
              }
            }}
            className="bg-white dark:bg-neutral-900 border border-neutral-300 text-xs font-bold px-2 py-1.5 rounded-xl outline-none cursor-pointer w-[72px] shadow-2xs"
            title="Interligne"
          >
            <option value="default">↕ Auto</option>
            <option value="1">1.0</option>
            <option value="1.15">1.15</option>
            <option value="1.5">1.5</option>
            <option value="1.6">1.6</option>
            <option value="1.8">1.8</option>
            <option value="2">2.0</option>
            <option value="2.5">2.5</option>
            <option value="3">3.0</option>
          </select>

          {/* Lists */}
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBulletList().run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center ${editor.isActive('bulletList') ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-700 dark:text-neutral-300'}`} title="Liste à puces"><span className="material-symbols-outlined text-lg">format_list_bulleted</span></button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleOrderedList().run()} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center ${editor.isActive('orderedList') ? 'bg-neutral-300 text-black' : 'hover:bg-neutral-200/70 text-neutral-700 dark:text-neutral-300'}`} title="Liste numérotée"><span className="material-symbols-outlined text-lg">format_list_numbered</span></button>

          <div className="w-[1px] h-5 sm:h-6 bg-neutral-300 mx-0.5 sm:mx-1"></div>

          {/* Inserts */}
          <button onClick={handleImportButtonClick} title="Importer un manuscrit (.docx, .epub)" className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-orange-100/70 text-neutral-800 dark:text-neutral-200 hover:text-secondary flex items-center justify-center transition-colors"><span className="material-symbols-outlined text-lg">file_upload</span></button>
          <button onClick={() => setIsImageModalOpen(true)} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-orange-100/70 text-neutral-800 dark:text-neutral-200 hover:text-secondary flex items-center justify-center transition-colors" title="Insérer une image"><span className="material-symbols-outlined text-lg">image</span></button>
          <button onClick={() => setIsLinkModalOpen(true)} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-orange-100/70 text-neutral-800 dark:text-neutral-200 hover:text-secondary flex items-center justify-center transition-colors" title="Insérer un lien"><span className="material-symbols-outlined text-lg">link</span></button>
          <div className="relative" ref={tablePickerBtnRef}>
            <button onClick={() => {
              const next = !showTablePicker;
              if (next && tablePickerBtnRef.current) {
                const rect = tablePickerBtnRef.current.getBoundingClientRect();
                const pickerWidth = 222;
                setTablePickerPos({ top: rect.bottom + 4, left: Math.max(8, rect.right - pickerWidth) });
              }
              setShowTablePicker(next);
            }} className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-orange-100/70 text-neutral-800 dark:text-neutral-200 hover:text-secondary flex items-center justify-center transition-colors ${showTablePicker ? "bg-orange-100/70 text-secondary" : ""}`} title="Insérer un tableau"><span className="material-symbols-outlined text-lg">table_chart</span></button>
            {showTablePicker && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => { setShowTablePicker(false); setTableHover({ rows: 0, cols: 0 }); }} />
                <div className="fixed z-50 bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-neutral-200 dark:border-neutral-800 p-3" style={tablePickerPos}>
                  <div className="grid gap-[3px]" style={{ gridTemplateColumns: "repeat(10, 18px)" }} onMouseLeave={() => setTableHover({ rows: 0, cols: 0 })}>
                    {Array.from({ length: 8 }).map((_, r) =>
                      Array.from({ length: 10 }).map((_, c) => {
                        const active = r < tableHover.rows && c < tableHover.cols;
                        return (
                          <button
                            key={`${r}-${c}`}
                            onMouseEnter={() => setTableHover({ rows: r + 1, cols: c + 1 })}
                            onClick={() => handleInsertTable(r + 1, c + 1)}
                            className={`w-[18px] h-[18px] rounded-[3px] border transition-colors ${active ? "bg-secondary border-secondary" : "bg-neutral-50 dark:bg-neutral-800/50 border-neutral-200 dark:border-neutral-800 hover:border-secondary/50"}`}
                          />
                        );
                      })
                    )}
                  </div>
                  <div className="mt-2 text-center text-xs font-bold text-neutral-600 dark:text-neutral-400">
                    {tableHover.rows > 0 ? `${tableHover.cols} × ${tableHover.rows}` : "Glissez pour choisir"}
                  </div>
                </div>
              </>
            )}
          </div>
          <button onClick={handleAddNewPage} className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl hover:bg-orange-100/70 text-neutral-800 dark:text-neutral-200 hover:text-secondary flex items-center justify-center transition-colors" title="Saut de page"><span className="material-symbols-outlined text-lg">post_add</span></button>
        </div>
      </div>

      {/* ================= 3. RULER BAR ================= */}
      {showRuler && (
        <div className="h-6 bg-neutral-100 dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-800 hidden sm:flex items-center justify-center shrink-0 select-none overflow-hidden">
          <div className="max-w-[794px] w-full flex items-center justify-between text-[9px] font-mono text-neutral-400 px-4">
            <span>| 1</span><span>| 2</span><span>| 3</span><span>| 4</span><span>| 5</span><span>| 6</span><span>| 7</span><span>| 8</span><span>| 9</span><span>| 10</span><span>| 11</span><span>| 12</span><span>| 13</span><span>| 14</span><span>| 15</span><span>| 16</span>
          </div>
        </div>
      )}

      {/* ================= 4. EDITOR CANVAS WITH TIPTAP PRO PAGES ================= */}
      <div className={`editor-scroll-container relative flex-1 overflow-y-auto overflow-x-auto flex flex-col items-center p-2 sm:p-8 ${documentVariant === "outline" ? "iris-outline-mode bg-[#FBF6F1]" : "bg-[#F3F4F6]"}`}>
        {/* En-tête de canevas (hors document, jamais enregistré) : emplacement
            de couverture, bandeau « ceci est le sommaire »… fourni par la page. */}
        {canvasHeader && <div className="w-full max-w-[794px] mb-4 sm:mb-6 shrink-0">{canvasHeader}</div>}
        
        {/* Enveloppe de compensation du zoom.
         *
         * `transform: scale()` ne change PAS la boîte de mise en page : à 50 %,
         * le manuscrit s'affichait deux fois plus petit mais continuait de
         * réserver toute sa hauteur d'origine, laissant un immense vide gris
         * sous le texte — précisément le zoom appliqué par défaut sur mobile.
         * À l'inverse, au-delà de 100 %, la compensation reposait sur une
         * constante magique (1123 px, la hauteur d'UNE page A4), donc fausse
         * dès le deuxième chapitre.
         *
         * On mesure ici la hauteur réelle du contenu et on donne à
         * l'enveloppe la hauteur effectivement occupée après mise à
         * l'échelle. Le défilement devient exact à tous les niveaux de zoom. */}
        <div
          style={{
            height: contentHeight ? `${contentHeight * (zoomLevel / 100)}px` : undefined,
            width: "100%",
          }}
        >
        <div
          className="relative z-10 w-full transition-transform duration-150 flex flex-col items-center"
          ref={editorContainerRef}
          style={{
            transform: `scale(${zoomLevel / 100})`,
            transformOrigin: "top center",
          }}
        >
          {/* Contextual AI BubbleMenu */}
          {editor && (
            <BubbleMenu
              editor={editor}
              // Tiptap v3 positionne le menu avec Floating UI (`options`), et non plus
              // Tippy (`tippyOptions`, ignoré et transmis tel quel au DOM).
              options={{
                placement: 'top',
                offset: typeof window !== "undefined" && window.innerWidth < 768 ? 65 : 8,
              }}
              className="flex flex-col bg-white dark:bg-neutral-900/95 backdrop-blur-md border border-neutral-200/90 shadow-2xl rounded-2xl px-2 py-1.5 z-50 overflow-hidden max-w-[92vw]"
            >
              <div className="flex items-center gap-1 flex-wrap">
              <button
                onClick={() => handleContextualAction("reformuler")}
                disabled={isAiLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:text-secondary hover:bg-neutral-100 dark:bg-neutral-800 rounded-xl transition-colors disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">edit_note</span>
                Reformuler
              </button>
              <div className="w-[1px] h-4 bg-neutral-200"></div>
              <button
                onClick={() => handleContextualAction("enrichir")}
                disabled={isAiLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:text-secondary hover:bg-neutral-100 dark:bg-neutral-800 rounded-xl transition-colors disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                Enrichir
              </button>
              <div className="w-[1px] h-4 bg-neutral-200"></div>
              <button
                onClick={() => handleContextualAction("etendre")}
                disabled={isAiLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:text-secondary hover:bg-neutral-100 dark:bg-neutral-800 rounded-xl transition-colors disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">add_circle</span>
                Étendre
              </button>
              <div className="w-[1px] h-4 bg-neutral-200"></div>
              <button
                onClick={() => handleContextualAction("corriger")}
                disabled={isAiLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:text-secondary hover:bg-neutral-100 dark:bg-neutral-800 rounded-xl transition-colors disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">spellcheck</span>
                Corriger
              </button>

              {onContextualAiAction && (
                <>
                  <div className="w-[1px] h-4 bg-neutral-200"></div>
                  <button
                    onClick={openInlineAi}
                    disabled={isAiLoading}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-secondary hover:bg-orange-50 rounded-xl transition-colors disabled:opacity-50"
                    title="Donner une instruction libre à Iris sur ce passage"
                  >
                    <span className="material-symbols-outlined text-[16px]">auto_fix_high</span>
                    Iris
                  </button>
                </>
              )}

              {onSendSelectionToChat && (
                <>
                  <div className="w-[1px] h-4 bg-neutral-200"></div>
                  <button
                    onClick={handleSendToChat}
                    disabled={isAiLoading}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:text-secondary hover:bg-neutral-100 dark:bg-neutral-800 rounded-xl transition-colors disabled:opacity-50"
                    title="Envoyer ce passage au chat Iris pour le modifier"
                  >
                    <span className="material-symbols-outlined text-[16px]">forum</span>
                    Envoyer au chat
                  </button>
                </>
              )}
              </div>

              {showInlineAi && (
                <div className="flex items-center gap-1.5 mt-1.5 pt-1.5 border-t border-neutral-200/80 dark:border-neutral-800">
                  <input
                    autoFocus
                    value={inlineInstruction}
                    onChange={(e) => setInlineInstruction(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") { e.preventDefault(); handleCustomInlineAction(); }
                      if (e.key === "Escape") { setShowInlineAi(false); pendingSelRef.current = null; }
                    }}
                    placeholder="Que faire de ce passage ? (ex: rends-le plus percutant)"
                    className="flex-1 min-w-[220px] bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-secondary text-neutral-900 dark:text-neutral-100"
                  />
                  <button
                    onClick={handleCustomInlineAction}
                    disabled={isAiLoading || !inlineInstruction.trim()}
                    className="bg-secondary text-white text-xs font-bold px-3 py-1.5 rounded-lg disabled:opacity-50 flex items-center gap-1"
                    title="Appliquer"
                  >
                    {isAiLoading
                      ? <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
                      : <span className="material-symbols-outlined text-[16px]">send</span>}
                  </button>
                </div>
              )}
            </BubbleMenu>
          )}
          
          <EditorContent 
            editor={editor} 
            className="manuscript-page-editor w-full flex justify-center focus:outline-none"
          />

          {/* 21 Google Fonts Stylesheet and TipTap Pro Pages CSS */}
          <style dangerouslySetInnerHTML={{__html: `
            @import url('${GOOGLE_FONTS_IMPORT}');
            @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&display=swap');

            .tiptap-page {
              background-color: white;
              box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.05);
              margin-bottom: 2rem;
              border: 1px solid #e5e7eb;
              margin-left: auto;
              margin-right: auto;
              box-sizing: border-box;
            }

            .tiptap:focus {
              outline: none;
            }

            /* SOMMAIRE : présenté comme un PLAN de travail (fiche pointillée,
               teinte chaude), pour qu'il ne soit jamais pris pour le livre. */
            .iris-outline-mode .tiptap-page {
              background-color: #FFFDF9;
              border: 2px dashed #F4C5BC;
              box-shadow: none;
            }
            /* …mais composé comme la page de sommaire d'un livre publié :
               titres de chapitre en gras, intertitres en retrait, sans puces. */
            .iris-outline-mode .tiptap h1 {
              text-align: center;
              letter-spacing: 0.02em;
              margin-bottom: 1.5em;
            }
            .iris-outline-mode .tiptap :is(ul, ol):not(li *) {
              list-style: none;
              padding-left: 0;
            }
            .iris-outline-mode .tiptap :is(ul, ol):not(li *) > li {
              margin: 0 0 1.1em;
            }
            .iris-outline-mode .tiptap :is(ul, ol):not(li *) > li > p {
              text-align: left;
              margin: 0;
            }
            .iris-outline-mode .tiptap :is(ul, ol):not(li *) > li > p:first-child strong {
              font-family: var(--book-display-font, 'Playfair Display'), Georgia, serif;
              font-size: 1.08em;
            }
            .iris-outline-mode .tiptap :is(ul, ol):not(li *) > li > p em {
              color: #6b7280;
              font-size: 0.92em;
            }
            .iris-outline-mode .tiptap li ul {
              list-style: none;
              padding-left: 1.6em;
              margin: 0.2em 0 0;
            }
            .iris-outline-mode .tiptap li ul p {
              text-align: left;
              margin: 0;
              color: #4b5563;
              line-height: 1.6;
            }

            .tiptap a {
              color: #2563eb;
              text-decoration: underline;
              cursor: pointer;
            }

            /* APERÇU FIDÈLE À L'EXPORT (WYSIWYG) : corps en serif de livre et
               titres en police display, pour que l'auteur voie dans l'éditeur
               le même rendu (deux polices) que dans le PDF exporté. Les polices
               par défaut correspondent à la palette d'export ; une police
               choisie manuellement sur un texte (font picker) reste prioritaire. */
            .tiptap {
              font-family: var(--book-body-font, 'Merriweather'), Georgia, 'Times New Roman', serif;
              color: #1f2937;
            }

            .tiptap p, .tiptap h1, .tiptap h2, .tiptap h3, .tiptap h4, .tiptap h5 {
              line-height: 1.7;
              margin-bottom: 0.5em;
            }

            .tiptap p {
              text-align: justify;
            }

            .tiptap h1, .tiptap h2, .tiptap h3, .tiptap h4 {
              font-family: var(--book-display-font, 'Playfair Display'), Georgia, serif;
            }

            .tiptap h1 {
              font-size: 2em;
              font-weight: 700;
              margin-top: 0.6em;
              margin-bottom: 0.4em;
              text-align: center;
            }

            .tiptap h2 {
              font-size: 1.5em;
              font-weight: 700;
              margin-top: 0.8em;
              margin-bottom: 0.4em;
            }

            .tiptap h3 {
              font-size: 1.25em;
              font-weight: 700;
              margin-top: 0.9em;
              margin-bottom: 0.3em;
            }

            /* Saut de page / début de chapitre — rendu VISIBLE dans l'éditeur,
               pour refléter le fait qu'à l'export chaque chapitre démarre sur
               une nouvelle page (avant, l'éditeur n'affichait rien). */
            .tiptap hr[data-page-break],
            .tiptap hr {
              border: none;
              border-top: 2px dashed #cbd5e1;
              margin: 2.5rem 0 2rem;
              position: relative;
            }
            .tiptap hr[data-page-break]::after {
              content: '⤓ nouvelle page';
              position: absolute;
              top: -0.75em;
              left: 50%;
              transform: translateX(-50%);
              background: #fff;
              padding: 0 0.75rem;
              font-family: 'Outfit', sans-serif;
              font-size: 0.65rem;
              letter-spacing: 0.08em;
              text-transform: uppercase;
              color: #94a3b8;
            }

            /* Lettrine : rendu propre dans l'éditeur (aperçu de l'export). */
            .tiptap p.drop-cap::first-letter {
              font-family: var(--book-display-font, 'Playfair Display'), serif;
              font-size: 3.2em;
              font-weight: 700;
              line-height: 0.9;
              float: left;
              margin: 0.05em 0.08em 0 0;
              color: #1a1a1a;
            }

            .tiptap blockquote {
              border-left: 3px solid #cbd5e1;
              padding-left: 1rem;
              margin-left: 0;
              margin-right: 0;
              font-style: italic;
              color: #475569;
            }

            /* Page de storybook : l'illustration porte la page, le texte la
               légende. Centré et aéré, jamais justifié (des phrases de huit
               mots justifiées créent d'énormes lézardes). */
            .tiptap .story-page {
              display: flex;
              flex-direction: column;
              align-items: center;
              gap: 14px;
              margin: 1.75rem 0;
              padding: 18px;
              border-radius: 16px;
              background: #fffdf8;
              border: 1px solid #f0e6d2;
              break-inside: avoid;
              page-break-inside: avoid;
            }
            .tiptap .story-page img {
              max-width: 100%;
              max-height: 62vh;
              object-fit: contain;
              border-radius: 12px;
            }
            .tiptap .story-page p {
              text-align: center;
              text-indent: 0;
              font-size: 1.15em;
              line-height: 1.7;
              margin: 0;
              max-width: 46ch;
            }
            .tiptap .story-page > *:last-child { margin-bottom: 0; }

            /* Encadrés / Callouts */
            .tiptap .callout {
              border-left: 4px solid #94a3b8;
              border-radius: 8px;
              padding: 12px 16px;
              margin: 1.25rem 0;
              background: #f1f5f9;
            }
            .tiptap .callout > *:first-child { margin-top: 0; }
            .tiptap .callout > *:last-child { margin-bottom: 0; }
            .tiptap .callout::before {
              display: block;
              font-size: 0.7rem;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 0.04em;
              margin-bottom: 6px;
            }
            .tiptap .callout-info { background: #eff6ff; border-left-color: #3b82f6; }
            .tiptap .callout-info::before { content: "Information"; color: #1d4ed8; }
            .tiptap .callout-warning { background: #fff7ed; border-left-color: #f97316; }
            .tiptap .callout-warning::before { content: "Attention"; color: #c2410c; }
            .tiptap .callout-tip { background: #f0fdf4; border-left-color: #22c55e; }
            .tiptap .callout-tip::before { content: "Conseil"; color: #15803d; }
            .tiptap .callout-example { background: #faf5ff; border-left-color: #a855f7; }
            .tiptap .callout-example::before { content: "Exemple"; color: #7e22ce; }

            /* Chiffre clé / Key Figure */
            .tiptap .key-figure {
              text-align: center;
              padding: 24px 20px;
              margin: 1.5rem auto;
              max-width: 320px;
              background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
              border-radius: 12px;
              font-size: 1.5rem;
              font-weight: 800;
              color: #92400e;
              border: 2px solid #f59e0b;
              line-height: 1.3;
            }

            /* Citation en avant / Pull Quote */
            .tiptap .pull-quote {
              text-align: center;
              font-size: 1.25rem;
              font-style: italic;
              color: #334155;
              padding: 20px 32px;
              margin: 1.5rem 2rem;
              border-top: 2px solid #cbd5e1;
              border-bottom: 2px solid #cbd5e1;
              position: relative;
              line-height: 1.6;
            }
            .tiptap .pull-quote::before {
              content: "\\201C";
              position: absolute;
              top: -18px;
              left: 50%;
              transform: translateX(-50%);
              font-size: 3rem;
              color: #94a3b8;
              background: white;
              padding: 0 8px;
              line-height: 1;
              font-style: normal;
            }

            /* Lettrine / Drop Cap */
            .tiptap .drop-cap::first-letter {
              float: left;
              font-size: 3.8em;
              line-height: 0.8;
              padding-right: 8px;
              padding-top: 4px;
              font-weight: 700;
              color: #1e293b;
            }
            .tiptap .drop-cap {
              margin: 1rem 0;
              line-height: 1.6;
            }

            /* Séparateur décoratif / Section Divider */
            .tiptap .section-divider {
              text-align: center;
              padding: 12px 0;
              margin: 1.5rem 0;
              user-select: none;
              font-size: 1.2rem;
              color: #94a3b8;
              letter-spacing: 0.5em;
              cursor: default;
            }
            .tiptap .section-divider-stars::before { content: "* * *"; }
            .tiptap .section-divider-ornament::before { content: "❖ ❖ ❖"; }
            .tiptap .section-divider-line::before { content: "─────────────"; letter-spacing: 0; }
            .tiptap .section-divider-dots::before { content: "• • • • •"; }

            .tiptap ul {
              list-style-type: disc;
              padding-left: 1.5rem;
              margin-bottom: 0.5rem;
            }

            .tiptap ol {
              list-style-type: decimal;
              padding-left: 1.5rem;
              margin-bottom: 0.5rem;
            }

            .tiptap table {
              width: 100%;
              border-collapse: collapse;
              margin: 1.5rem 0;
            }

            .tiptap th, .tiptap td {
              border: 1px solid #d1d5db;
              padding: 8px 12px;
            }

            .tiptap th {
              background-color: #f8fafc;
              font-weight: bold;
            }

            @keyframes irisLiveEditFlash {
              0% { background-color: rgba(16, 185, 129, 0.32); box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.18); border-radius: 6px; }
              70% { background-color: rgba(16, 185, 129, 0.14); box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.08); border-radius: 6px; }
              100% { background-color: transparent; box-shadow: none; }
            }
            .iris-live-edit-flash {
              animation: irisLiveEditFlash 3s ease-out forwards;
            }
          ` }} />
        </div>
        </div>
      </div>

      {/* Hidden Manuscript Input */}
      <input
        ref={importInputRef}
        type="file"
        accept=".docx,.epub,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/epub+zip"
        onChange={handleImportFileChange}
        className="hidden"
      />

      {/* ================= MODALS ================= */}
      {isImageModalOpen && (
        <div className="fixed inset-0 bg-neutral-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-5 max-h-[88dvh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-neutral-100 dark:border-neutral-800 pb-3">
              <h3 className="font-heading font-extrabold text-lg text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">image</span>
                <span>Illustrer le Chapitre</span>
              </h3>
              <button onClick={() => setIsImageModalOpen(false)} className="text-neutral-400 hover:text-neutral-800 dark:text-neutral-200 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {/* Onglets Générer par IA vs Importer */}
            <div className="flex gap-1.5 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setImageModalTab("ai")}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  imageModalTab === "ai"
                    ? "bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs"
                    : "text-neutral-500 hover:text-neutral-800"
                }`}
              >
                <span className="material-symbols-outlined text-base text-secondary">auto_awesome</span>
                <span>Générer par IA · 20 pièces</span>
              </button>
              <button
                type="button"
                onClick={() => setImageModalTab("upload")}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  imageModalTab === "upload"
                    ? "bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs"
                    : "text-neutral-500 hover:text-neutral-800"
                }`}
              >
                <span className="material-symbols-outlined text-base">upload_file</span>
                <span>Importer / URL</span>
              </button>
            </div>

            {imageModalTab === "ai" ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-neutral-800 dark:text-neutral-200 mb-1.5">
                    Décrivez l&apos;illustration à créer
                  </label>
                  <textarea
                    rows={3}
                    value={aiIlluPrompt}
                    onChange={(e) => setAiIlluPrompt(e.target.value)}
                    placeholder="Ex : Une jeune entrepreneuse africaine gérant ses commandes clients sur son téléphone dans un atelier lumineux…"
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/40 text-xs font-medium focus:border-secondary outline-none resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-neutral-500 uppercase tracking-wider mb-1.5">Style</label>
                    <select
                      value={aiIlluStyle}
                      onChange={(e) => setAiIlluStyle(e.target.value as "editorial" | "diagram" | "photo" | "watercolor")}
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-semibold outline-none"
                    >
                      <option value="editorial">Illustration éditoriale</option>
                      <option value="diagram">Schéma / Infographie</option>
                      <option value="photo">Photo réaliste</option>
                      <option value="watercolor">Aquarelle / Conte</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-neutral-500 uppercase tracking-wider mb-1.5">Format</label>
                    <select
                      value={aiIlluRatio}
                      onChange={(e) => setAiIlluRatio(e.target.value as "16:9" | "4:3" | "1:1")}
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-semibold outline-none"
                    >
                      <option value="16:9">Panoramique (16:9)</option>
                      <option value="4:3">Classique (4:3)</option>
                      <option value="1:1">Carré (1:1)</option>
                    </select>
                  </div>
                </div>

                {aiIlluError && (
                  <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{aiIlluError}</p>
                )}

                {aiIlluPreview && (
                  <div className="rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={aiIlluPreview} alt="Aperçu illustration IA" className="w-full max-h-56 object-contain" />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={handleGenerateAiIllustration}
                    disabled={!aiIlluPrompt.trim() || isGeneratingIllu}
                    className="bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 px-4 py-2 rounded-xl text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className={`material-symbols-outlined text-sm ${isGeneratingIllu ? "animate-spin" : ""}`}>
                      {isGeneratingIllu ? "progress_activity" : "auto_awesome"}
                    </span>
                    <span>{isGeneratingIllu ? "Création en cours…" : aiIlluPreview ? "Régénérer" : "Générer l'image"}</span>
                  </button>

                  {aiIlluPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        insertImageIntoDOM(aiIlluPreview);
                        setAiIlluPreview(null);
                        setAiIlluPrompt("");
                      }}
                      className="bg-secondary text-white px-5 py-2 rounded-xl text-xs font-bold hover:bg-orange-600 transition-colors shadow-xs cursor-pointer"
                    >
                      Insérer dans le chapitre
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <label className={`w-full border-2 border-dashed p-5 rounded-2xl flex flex-col items-center justify-center transition-all ${isUploadingImage ? "border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/50 cursor-wait" : "border-neutral-300 hover:border-secondary bg-neutral-50 dark:bg-neutral-800/50 hover:bg-orange-50/50 cursor-pointer"}`}>
                    {isUploadingImage ? (
                      <>
                        <span className="material-symbols-outlined text-3xl text-secondary mb-1 animate-spin">progress_activity</span>
                        <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">Envoi de l&apos;image…</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-3xl text-secondary mb-1">upload_file</span>
                        <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">Cliquer pour choisir un fichier image</span>
                      </>
                    )}
                    <input type="file" accept="image/*" onChange={handleLocalFileUpload} disabled={isUploadingImage} className="hidden" />
                  </label>
                  {imageUploadError && (
                    <p className="text-xs font-medium text-red-600">{imageUploadError}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-neutral-800 dark:text-neutral-200 uppercase tracking-wider">Lien Web URL</label>
                  <input type="text" value={imageUrlInput} onChange={(e) => setImageUrlInput(e.target.value)} placeholder="https://exemple.com/image.jpg" className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium focus:border-secondary outline-none" />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                  <button onClick={() => setIsImageModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:bg-neutral-800">Annuler</button>
                  <button onClick={() => insertImageIntoDOM(imageUrlInput)} disabled={!imageUrlInput.trim()} className="bg-secondary text-white px-5 py-2 rounded-xl text-xs font-bold hover:bg-orange-600 transition-colors shadow-xs disabled:opacity-40 disabled:cursor-not-allowed">Insérer l&apos;image</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {isLinkModalOpen && (
        <div className="fixed inset-0 bg-neutral-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 max-h-[85dvh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-heading font-extrabold text-lg text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">link</span>
                <span>Insérer un Lien</span>
              </h3>
              <button onClick={() => setIsLinkModalOpen(false)} className="text-neutral-400 hover:text-neutral-800 dark:text-neutral-200">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="space-y-3">
              <input type="text" value={linkTextInput} onChange={(e) => setLinkTextInput(e.target.value)} placeholder="Texte du lien" className="w-full px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium outline-none" />
              <input type="text" value={linkUrlInput} onChange={(e) => setLinkUrlInput(e.target.value)} placeholder="URL (https://...)" className="w-full px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium outline-none" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setIsLinkModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-600 dark:text-neutral-400">Annuler</button>
              <button onClick={handleInsertLinkSubmit} className="bg-secondary text-white px-5 py-2 rounded-xl text-xs font-bold shadow-xs">Ajouter</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

RichManuscriptEditor.displayName = "RichManuscriptEditor";

export default RichManuscriptEditor;
