/**
 * Compositeur HD de couvertures de livres (1600 × 2400 px, ratio 2:3 KDP / eBook).
 *
 * Combine réellement :
 *   1. L'illustration IA (ou un fond dégradé stylisé si aucune image),
 *   2. Un gabarit éditorial lisible (voile de contraste, cadre, bandeau),
 *   3. La typographie complète (badge, titre avec retour à la ligne adaptatif,
 *      sous-titre, nom d'auteur) — sans jamais déborder.
 */

export type CoverTemplateId =
  | "bestseller-business"
  | "guide-moderne"
  | "roman-litteraire"
  | "bandeau-impact"
  | "heritage-africain"
  | "minimaliste-editorial";

export interface CoverTemplateDef {
  id: CoverTemplateId;
  name: string;
  tagline: string;
  bg: string;
  accent: string;
  textColor: string;
  subtextColor: string;
  titleFont: string;
  bodyFont: string;
  defaultBadge: string;
}

export const COVER_TEMPLATES: CoverTemplateDef[] = [
  {
    id: "bestseller-business",
    name: "Best-Seller Business",
    tagline: "Titre fort en haut, contraste cinéma",
    bg: "#0D0D0E",
    accent: "#F95738",
    textColor: "#FFFFFF",
    subtextColor: "#E5E7EB",
    titleFont: "Montserrat, Outfit, sans-serif",
    bodyFont: "Inter, Outfit, sans-serif",
    defaultBadge: "GUIDE PRATIQUE",
  },
  {
    id: "guide-moderne",
    name: "Guide Moderne",
    tagline: "Carte lisible en bas, visuel mis en valeur",
    bg: "#111827",
    accent: "#F95738",
    textColor: "#FFFFFF",
    subtextColor: "#D1D5DB",
    titleFont: "Outfit, Montserrat, sans-serif",
    bodyFont: "Inter, sans-serif",
    defaultBadge: "MÉTHODE COMPLÈTE",
  },
  {
    id: "roman-litteraire",
    name: "Roman Littéraire",
    tagline: "Sérif élégant centré, ambiance édition",
    bg: "#0F172A",
    accent: "#E2B86B",
    textColor: "#FFFFFF",
    subtextColor: "#E2E8F0",
    titleFont: "'Playfair Display', Georgia, serif",
    bodyFont: "'Cormorant Garamond', Georgia, serif",
    defaultBadge: "ROMAN",
  },
  {
    id: "bandeau-impact",
    name: "Bandeau Impact",
    tagline: "Bandeau haute visibilité (idéal Chariow & TikTok)",
    bg: "#18181B",
    accent: "#F95738",
    textColor: "#FFFFFF",
    subtextColor: "#F4F4F5",
    titleFont: "Montserrat, Outfit, sans-serif",
    bodyFont: "Inter, sans-serif",
    defaultBadge: "ÉDITION 2026",
  },
  {
    id: "heritage-africain",
    name: "Héritage & Prestige",
    tagline: "Cadre doré, teintes chaudes",
    bg: "#1C140F",
    accent: "#D97706",
    textColor: "#FFFBEB",
    subtextColor: "#FDE68A",
    titleFont: "'Playfair Display', Georgia, serif",
    bodyFont: "Outfit, sans-serif",
    defaultBadge: "COLLECTION PRESTIGE",
  },
  {
    id: "minimaliste-editorial",
    name: "Minimaliste Éditorial",
    tagline: "Bandeau titre épuré + fenêtre illustrée",
    bg: "#FAF8F5",
    accent: "#C84B31",
    textColor: "#141413",
    subtextColor: "#57534E",
    titleFont: "'Playfair Display', Georgia, serif",
    bodyFont: "Inter, sans-serif",
    defaultBadge: "ÉDITION ORIGINALE",
  },
];

export function getCoverTemplate(id: string | undefined): CoverTemplateDef {
  return COVER_TEMPLATES.find((t) => t.id === id) || COVER_TEMPLATES[0];
}

export interface CoverRenderOptions {
  templateId: CoverTemplateId;
  title: string;
  subtitle?: string;
  author?: string;
  badge?: string;
  bgColor?: string;
  accentColor?: string;
  coverImageUrl?: string | null;
  showTypography?: boolean;
  width?: number;
  height?: number;
}

/** Charge une image pour le canvas sans déclencher d'erreur CORS tainted-canvas. */
async function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;

  const fromUrl = (url: string, withCors: boolean) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (withCors) img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Impossible de charger l'image"));
      img.src = url;
    });

  if (src.startsWith("data:") || src.startsWith("blob:")) {
    try {
      return await fromUrl(src, false);
    } catch {
      return null;
    }
  }

  // Tente d'abord via fetch → blob URL (contourne proprement le taint canvas quand CORS est ouvert)
  try {
    const res = await fetch(src, { mode: "cors" });
    if (res.ok) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      try {
        return await fromUrl(objUrl, false);
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }
  } catch {
    // Repli direct avec crossOrigin
  }

  try {
    return await fromUrl(src, true);
  } catch {
    return null;
  }
}

/** Découpe un texte en lignes qui tiennent dans `maxWidth` px. */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(" ");
        lines.push(rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

/** Dessine une image en mode CSS `object-fit: cover` dans le rectangle cible. */
function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = dw / Math.max(1, dh);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

/** Calcule une taille de titre qui ne déborde pas pour la largeur donnée. */
function fitTitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontFamily: string,
  weight: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  maxLines: number
): { fontSize: number; lines: string[] } {
  for (let size = startSize; size >= minSize; size -= 6) {
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    const lines = wrapText(ctx, text, maxWidth, maxLines);
    const widest = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
    if (widest <= maxWidth && lines.length <= maxLines) {
      return { fontSize: size, lines };
    }
  }
  ctx.font = `${weight} ${minSize}px ${fontFamily}`;
  return { fontSize: minSize, lines: wrapText(ctx, text, maxWidth, maxLines) };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Rend la couverture finale HD (1600×2400 par défaut) sur un canvas HTML5.
 */
export async function renderCoverToCanvas(opts: CoverRenderOptions): Promise<HTMLCanvasElement> {
  const W = opts.width ?? 1600;
  const H = opts.height ?? 2400;
  const tpl = getCoverTemplate(opts.templateId);
  const bg = opts.bgColor || tpl.bg;
  const accent = opts.accentColor || tpl.accent;
  const title = (opts.title || "Titre du livre").trim();
  const subtitle = (opts.subtitle || "").trim();
  const author = (opts.author || "").trim();
  const badge = (opts.badge ?? tpl.defaultBadge).trim();
  const showTypography = opts.showTypography !== false;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Attendre le chargement des polices web si disponible
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
    } catch {
      /* non bloquant */
    }
  }

  const img = opts.coverImageUrl ? await loadImageSafe(opts.coverImageUrl) : null;

  // 1. FOND DE BASE
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (tpl.id === "minimaliste-editorial" && showTypography) {
    // Gabarit éditorial : tiers supérieur épuré, 2/3 inférieurs = fenêtre illustrée
    const imgY = Math.round(H * 0.36);
    const padX = Math.round(W * 0.08);
    const imgW = W - padX * 2;
    const imgH = H - imgY - Math.round(H * 0.09);

    ctx.save();
    drawRoundedRect(ctx, padX, imgY, imgW, imgH, 24);
    ctx.clip();
    if (img) {
      drawImageCover(ctx, img, padX, imgY, imgW, imgH);
    } else {
      const grad = ctx.createLinearGradient(padX, imgY, padX + imgW, imgY + imgH);
      grad.addColorStop(0, "#1C1917");
      grad.addColorStop(1, accent);
      ctx.fillStyle = grad;
      ctx.fillRect(padX, imgY, imgW, imgH);
    }
    ctx.restore();

    // Titre en haut (sombre sur fond crème)
    ctx.textAlign = "left";
    const textX = padX;
    let cursorY = Math.round(H * 0.075);

    if (badge) {
      ctx.fillStyle = accent;
      ctx.font = `700 30px ${tpl.bodyFont}`;
      ctx.fillText(badge.toUpperCase(), textX, cursorY);
      cursorY += 56;
    }

    const { fontSize, lines } = fitTitle(ctx, title, tpl.titleFont, "800", imgW, 108, 56, 3);
    ctx.fillStyle = tpl.textColor;
    ctx.font = `800 ${fontSize}px ${tpl.titleFont}`;
    for (const line of lines) {
      cursorY += fontSize * 1.12;
      ctx.fillText(line, textX, cursorY);
    }

    if (subtitle) {
      cursorY += 42;
      ctx.fillStyle = tpl.subtextColor;
      ctx.font = `500 38px ${tpl.bodyFont}`;
      for (const sLine of wrapText(ctx, subtitle, imgW, 2)) {
        ctx.fillText(sLine, textX, cursorY);
        cursorY += 48;
      }
    }

    if (author) {
      ctx.fillStyle = tpl.textColor;
      ctx.font = `700 40px ${tpl.bodyFont}`;
      ctx.fillText(author.toUpperCase(), textX, H - Math.round(H * 0.038));
    }
    return canvas;
  }

  // 2. ILLUSTRATION PLEIN CADRE (pour les 5 autres gabarits)
  if (img) {
    drawImageCover(ctx, img, 0, 0, W, H);
  } else {
    // Fond graphique riche quand pas d'image IA
    const grad = ctx.createRadialGradient(W * 0.8, H * 0.18, 60, W * 0.5, H * 0.5, H * 0.85);
    grad.addColorStop(0, accent);
    grad.addColorStop(0.45, bg);
    grad.addColorStop(1, "#050506");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  if (!showTypography) {
    return canvas;
  }

  // 3. VOILES DE CONTRASTE & MISE EN PAGE PAR GABARIT
  const pad = Math.round(W * 0.085);
  const contentW = W - pad * 2;

  if (tpl.id === "guide-moderne") {
    // Dégradé bas + carte moderne semi-transparente
    const botGrad = ctx.createLinearGradient(0, H * 0.45, 0, H);
    botGrad.addColorStop(0, "rgba(0,0,0,0)");
    botGrad.addColorStop(0.55, "rgba(10,12,18,0.82)");
    botGrad.addColorStop(1, "rgba(10,12,18,0.96)");
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);

    const cardX = pad - 20;
    const cardW = contentW + 40;
    const cardY = Math.round(H * 0.56);
    const cardH = H - cardY - pad + 10;

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.fillStyle = "rgba(15, 18, 26, 0.78)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    let y = cardY + 76;
    ctx.textAlign = "left";
    if (badge) {
      ctx.font = `800 28px ${tpl.bodyFont}`;
      const bw = ctx.measureText(badge.toUpperCase()).width + 48;
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, pad + 16, y - 34, bw, 52, 26);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(badge.toUpperCase(), pad + 40, y + 2);
      y += 64;
    }

    const { fontSize, lines } = fitTitle(ctx, title, tpl.titleFont, "800", contentW - 32, 104, 54, 4);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 ${fontSize}px ${tpl.titleFont}`;
    for (const line of lines) {
      y += fontSize * 1.12;
      ctx.fillText(line, pad + 16, y);
    }

    if (subtitle) {
      y += 50;
      ctx.fillStyle = "#D1D5DB";
      ctx.font = `500 38px ${tpl.bodyFont}`;
      for (const sLine of wrapText(ctx, subtitle, contentW - 32, 2)) {
        ctx.fillText(sLine, pad + 16, y);
        y += 50;
      }
    }

    if (author) {
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 40px ${tpl.bodyFont}`;
      ctx.fillText(author, pad + 16, cardY + cardH - 52);
    }
    return canvas;
  }

  if (tpl.id === "bandeau-impact") {
    // Bandeau fort centré-bas très lisible en miniature
    const bandY = Math.round(H * 0.56);
    const bandH = Math.round(H * 0.32);

    ctx.fillStyle = "rgba(12, 12, 14, 0.88)";
    ctx.fillRect(0, bandY, W, bandH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, bandY, W, 14);
    ctx.fillRect(0, bandY + bandH - 8, W, 8);

    ctx.textAlign = "center";
    let y = bandY + 84;
    if (badge) {
      ctx.fillStyle = accent;
      ctx.font = `800 30px ${tpl.bodyFont}`;
      ctx.fillText(badge.toUpperCase(), W / 2, y);
      y += 32;
    }

    const { fontSize, lines } = fitTitle(ctx, title.toUpperCase(), tpl.titleFont, "900", contentW, 110, 56, 3);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `900 ${fontSize}px ${tpl.titleFont}`;
    for (const line of lines) {
      y += fontSize * 1.12;
      ctx.fillText(line, W / 2, y);
    }

    if (subtitle) {
      y += 46;
      ctx.fillStyle = "#E4E4E7";
      ctx.font = `500 36px ${tpl.bodyFont}`;
      for (const sLine of wrapText(ctx, subtitle, contentW, 2)) {
        ctx.fillText(sLine, W / 2, y);
        y += 46;
      }
    }

    if (author) {
      const botGrad = ctx.createLinearGradient(0, H * 0.86, 0, H);
      botGrad.addColorStop(0, "rgba(0,0,0,0)");
      botGrad.addColorStop(1, "rgba(0,0,0,0.85)");
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, H * 0.86, W, H * 0.14);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 44px ${tpl.bodyFont}`;
      ctx.fillText(author.toUpperCase(), W / 2, H - 72);
    }
    return canvas;
  }

  // Gabarits plein cadre avec dégradé haut & bas : bestseller-business, roman-litteraire, heritage-africain
  const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.52);
  topGrad.addColorStop(0, "rgba(0,0,0,0.86)");
  topGrad.addColorStop(0.6, "rgba(0,0,0,0.48)");
  topGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, H * 0.52);

  const botGrad = ctx.createLinearGradient(0, H * 0.72, 0, H);
  botGrad.addColorStop(0, "rgba(0,0,0,0)");
  botGrad.addColorStop(0.55, "rgba(0,0,0,0.65)");
  botGrad.addColorStop(1, "rgba(0,0,0,0.92)");
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, H * 0.72, W, H * 0.28);

  if (tpl.id === "heritage-africain") {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(52, 52, W - 104, H - 104);
    ctx.strokeStyle = "rgba(255,251,235,0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(70, 70, W - 140, H - 140);
  }

  const isCentered = tpl.id === "roman-litteraire" || tpl.id === "heritage-africain";
  ctx.textAlign = isCentered ? "center" : "left";
  const anchorX = isCentered ? W / 2 : pad;

  let y = Math.round(H * 0.085);

  if (badge) {
    ctx.fillStyle = accent;
    ctx.font = `800 30px ${tpl.bodyFont}`;
    ctx.fillText(badge.toUpperCase(), anchorX, y);
    y += 28;
    // Fine barre d'accent
    ctx.fillStyle = accent;
    if (isCentered) {
      ctx.fillRect(W / 2 - 70, y, 140, 6);
    } else {
      ctx.fillRect(pad, y, 120, 8);
    }
    y += 38;
  }

  const displayTitle = tpl.id === "bestseller-business" ? title.toUpperCase() : title;
  const { fontSize, lines } = fitTitle(
    ctx,
    displayTitle,
    tpl.titleFont,
    tpl.id === "roman-litteraire" ? "700" : "900",
    contentW,
    120,
    58,
    4
  );

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = tpl.textColor;
  ctx.font = `${tpl.id === "roman-litteraire" ? "700" : "900"} ${fontSize}px ${tpl.titleFont}`;
  for (const line of lines) {
    y += fontSize * 1.12;
    ctx.fillText(line, anchorX, y);
  }
  ctx.restore();

  if (subtitle) {
    y += 52;
    ctx.fillStyle = tpl.subtextColor;
    ctx.font = `500 40px ${tpl.bodyFont}`;
    for (const sLine of wrapText(ctx, subtitle, contentW, 3)) {
      ctx.fillText(sLine, anchorX, y);
      y += 52;
    }
  }

  if (author) {
    ctx.fillStyle = accent;
    if (isCentered) {
      ctx.fillRect(W / 2 - 50, H - 178, 100, 4);
    } else {
      ctx.fillRect(pad, H - 178, 90, 5);
    }
    ctx.fillStyle = tpl.textColor;
    ctx.font = `700 46px ${tpl.bodyFont}`;
    ctx.fillText(author.toUpperCase(), anchorX, H - 104);
  }

  return canvas;
}
