/**
 * Compartilhamento dos cartões como imagem (PNG vertical 1080x1920, formato "stories").
 * A imagem é desenhada direto em <canvas>, sem dependências, a partir do mesmo modelo de texto usado na tela.
 * As funções puras (layout de capas, quebra de texto, temas) são testadas em Node; o desenho exige navegador.
 */

export interface CoverItem {
  url: string | null;
  title: string;
  /** Tile de "+N livros" quando há mais capas do que cabem. */
  more?: number;
}

export interface ShareModel {
  eyebrow: string;
  big?: string;
  bigSize?: 'xl' | 'lg';
  text?: string;
  textSize?: 'md' | 'lg';
  sub?: string;
  rows?: { label: string; value: string; note?: string }[];
  covers?: CoverItem[];
  hero?: { url: string | null; title: string; subtitle: string };
  fine?: string;
}

export interface ThemeDef {
  stops: [string, string, string];
  text: string;
}

// Fonte única das cores: a tela usa estes valores em CSS e a imagem, em canvas.
export const THEMES: Record<string, ThemeDef> = {
  purple: { stops: ['#5b21b6', '#7c3aed', '#a78bfa'], text: '#ffffff' },
  pink: { stops: ['#be185d', '#ec4899', '#fb923c'], text: '#ffffff' },
  green: { stops: ['#065f46', '#10b981', '#6ee7b7'], text: '#04251b' },
  blue: { stops: ['#1e3a8a', '#2563eb', '#38bdf8'], text: '#ffffff' },
  yellow: { stops: ['#f59e0b', '#fbbf24', '#fde68a'], text: '#2b1d00' },
  teal: { stops: ['#0f766e', '#14b8a6', '#5eead4'], text: '#022a27' },
  violet: { stops: ['#312e81', '#6366f1', '#a5b4fc'], text: '#ffffff' },
  gold: { stops: ['#92400e', '#d97706', '#fcd34d'], text: '#ffffff' },
  rose: { stops: ['#9f1239', '#e11d48', '#fda4af'], text: '#ffffff' },
};

export function themeOf(id: string): ThemeDef {
  return THEMES[id] ?? THEMES.purple;
}

export function themeGradientCss(id: string): string {
  const [a, b, c] = themeOf(id).stops;
  return `linear-gradient(145deg, ${a}, ${b} 55%, ${c})`;
}

// ---------- capas ----------

export const MAX_COVER_TILES = 48;

export function coverGridColumns(n: number): number {
  if (n <= 1) return 1;
  if (n <= 2) return 2;
  if (n <= 6) return 3;
  if (n <= 12) return 4;
  if (n <= 20) return 5;
  if (n <= 30) return 6;
  if (n <= 42) return 7;
  return 8;
}

/** Limita a grade; o excedente vira um tile "+N". */
export function coversForDisplay(covers: CoverItem[]): CoverItem[] {
  if (covers.length <= MAX_COVER_TILES) return covers;
  const keep = covers.slice(0, MAX_COVER_TILES - 1);
  return [...keep, { url: null, title: '', more: covers.length - keep.length }];
}

// ---------- texto ----------

/** Quebra o texto em linhas que cabem em maxWidth; palavras maiores que a linha são partidas. */
export function wrapLines(measure: (s: string) => number, text: string, maxWidth: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';

  const flush = () => {
    if (current) lines.push(current);
    current = '';
  };

  for (const word of words) {
    if (measure(word) > maxWidth) {
      flush();
      let chunk = '';
      for (const ch of word) {
        if (measure(chunk + ch) > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else chunk += ch;
      }
      current = chunk;
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) current = candidate;
    else {
      flush();
      current = word;
    }
  }
  flush();
  return lines;
}

// ---------- desenho (navegador) ----------

export const SHARE_W = 1080;
export const SHARE_H = 1920;
const PAD = 96;
const TOP = 200; // zonas seguras: as redes sobrepõem controles no topo e na base
const BOTTOM_RESERVED = 340;
const BLOCK_GAP = 44;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Carrega a imagem com CORS. Se o servidor não permitir, devolve null (o canvas desenha um tile no lugar). */
export function loadImage(url: string, timeoutMs = 6000): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(url);
  if (cached) return cached;
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
  imageCache.set(url, p);
  return p;
}

interface Block {
  h: number;
  gapAfter: number;
  draw: (y: number) => void;
}

const font = (weight: number, size: number) => `${weight} ${size}px ${FONT}`;

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, item: { title: string; more?: number }, x: number, y: number, w: number, h: number, textColor: string) {
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, Math.max(8, w * 0.05));
  ctx.clip();
  if (img && img.naturalWidth > 0) {
    // object-fit: cover
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = textColor;
    ctx.globalAlpha = 0.92;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(800, Math.round(w * (item.more ? 0.34 : 0.45)));
    ctx.fillText(item.more ? `+${item.more}` : item.title.trim().charAt(0).toUpperCase() || '?', x + w / 2, y + h / 2);
  }
  ctx.restore();
}

export async function renderShareImage(model: ShareModel, themeId: string, footer: string): Promise<Blob> {
  const theme = themeOf(themeId);
  const canvas = document.createElement('canvas');
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível neste navegador');

  const covers = model.covers ? coversForDisplay(model.covers) : [];
  const urls = [...covers.map((c) => c.url), model.hero?.url ?? null].filter((u): u is string => !!u);
  const images = new Map<string, HTMLImageElement | null>();
  await Promise.all(urls.map(async (u) => images.set(u, await loadImage(u))));

  // fundo
  const grad = ctx.createLinearGradient(0, 0, SHARE_W * 0.55, SHARE_H);
  grad.addColorStop(0, theme.stops[0]);
  grad.addColorStop(0.55, theme.stops[1]);
  grad.addColorStop(1, theme.stops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);

  const maxW = SHARE_W - PAD * 2;
  const measureAt = (f: string) => (s: string) => {
    ctx.font = f;
    return ctx.measureText(s).width;
  };

  interface TextOpts {
    text: string;
    weight: number;
    size: number;
    minSize: number;
    maxLines: number;
    lineHeight: number;
    alpha?: number;
    upper?: boolean;
    gapAfter?: number;
  }

  const textBlock = (o: TextOpts): Block => {
    const text = o.upper ? o.text.toUpperCase() : o.text;
    let size = o.size;
    let lines = wrapLines(measureAt(font(o.weight, size)), text, maxW);
    while (lines.length > o.maxLines && size > o.minSize) {
      size -= 4;
      lines = wrapLines(measureAt(font(o.weight, size)), text, maxW);
    }
    if (lines.length > o.maxLines) {
      lines = lines.slice(0, o.maxLines);
      lines[lines.length - 1] = lines[lines.length - 1].replace(/\s*\S{0,2}$/, '…');
    }
    const lh = size * o.lineHeight;
    return {
      h: lines.length * lh,
      gapAfter: o.gapAfter ?? BLOCK_GAP,
      draw: (y) => {
        ctx.save();
        ctx.fillStyle = theme.text;
        ctx.globalAlpha = o.alpha ?? 1;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = font(o.weight, size);
        lines.forEach((line, i) => ctx.fillText(line, SHARE_W / 2, y + i * lh + lh / 2));
        ctx.restore();
      },
    };
  };

  const hasCovers = covers.length > 0;
  const blocks: Block[] = [];
  blocks.push(textBlock({ text: model.eyebrow, weight: 800, size: 38, minSize: 28, maxLines: 3, lineHeight: 1.25, alpha: 0.88, upper: true }));

  if (model.big) {
    const lg = model.bigSize === 'lg';
    blocks.push(textBlock({ text: model.big, weight: 900, size: lg ? 170 : hasCovers || model.hero ? 210 : 340, minSize: 70, maxLines: lg ? 2 : 1, lineHeight: 1.02 }));
  }
  if (model.text) {
    const lg = model.textSize === 'lg';
    blocks.push(textBlock({ text: model.text, weight: 700, size: lg ? 78 : 62, minSize: 40, maxLines: 6, lineHeight: 1.25 }));
  }
  if (model.sub) blocks.push(textBlock({ text: model.sub, weight: 500, size: 44, minSize: 30, maxLines: 4, lineHeight: 1.3, alpha: 0.92 }));

  for (const row of model.rows ?? []) {
    blocks.push(textBlock({ text: row.label, weight: 800, size: 30, minSize: 24, maxLines: 1, lineHeight: 1.2, alpha: 0.75, upper: true, gapAfter: 6 }));
    blocks.push(textBlock({ text: row.note ? `${row.value} · ${row.note}` : row.value, weight: 800, size: 62, minSize: 34, maxLines: 2, lineHeight: 1.12, gapAfter: 38 }));
  }

  if (model.hero) {
    const { url, title, subtitle } = model.hero;
    const w = 440;
    const h = 660;
    blocks.push({
      h,
      gapAfter: BLOCK_GAP + 8,
      draw: (y) => {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 50;
        ctx.shadowOffsetY = 24;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        roundedRectPath(ctx, (SHARE_W - w) / 2, y, w, h, 24);
        ctx.fill();
        ctx.restore();
        drawCover(ctx, url ? (images.get(url) ?? null) : null, { title }, (SHARE_W - w) / 2, y, w, h, theme.text);
      },
    });
    blocks.push(textBlock({ text: title, weight: 900, size: 72, minSize: 44, maxLines: 3, lineHeight: 1.12, gapAfter: 14 }));
    blocks.push(textBlock({ text: subtitle, weight: 600, size: 42, minSize: 30, maxLines: 2, lineHeight: 1.25, alpha: 0.9 }));
  }

  // "fine" fica ancorado no rodapé, acima da zona reservada
  const fine = model.fine ? textBlock({ text: model.fine, weight: 500, size: 28, minSize: 22, maxLines: 6, lineHeight: 1.35, alpha: 0.82 }) : null;
  const bottomLimit = SHARE_H - BOTTOM_RESERVED - (fine ? fine.h + 36 : 0);
  const avail = bottomLimit - TOP;

  if (hasCovers) {
    const used = blocks.reduce((s, b) => s + b.h + b.gapAfter, 0);
    const maxH = Math.max(320, avail - used);
    const cols = coverGridColumns(covers.length);
    const rows = Math.ceil(covers.length / cols);
    const cg = cols >= 5 ? 12 : 18;
    const cellW = Math.min(330, (maxW - cg * (cols - 1)) / cols, (maxH - cg * (rows - 1)) / rows / 1.5);
    const cellH = cellW * 1.5;
    blocks.push({
      h: rows * cellH + (rows - 1) * cg,
      gapAfter: BLOCK_GAP,
      draw: (y) => {
        covers.forEach((c, i) => {
          const row = Math.floor(i / cols);
          const inRow = Math.min(cols, covers.length - row * cols);
          const rowW = inRow * cellW + (inRow - 1) * cg;
          const x = (SHARE_W - rowW) / 2 + (i % cols) * (cellW + cg);
          drawCover(ctx, c.url ? (images.get(c.url) ?? null) : null, c, x, y + row * (cellH + cg), cellW, cellH, theme.text);
        });
      },
    });
  }

  const total = blocks.reduce((s, b) => s + b.h, 0) + blocks.slice(0, -1).reduce((s, b) => s + b.gapAfter, 0);
  let y = TOP + Math.max(0, (avail - total) / 2);
  for (const b of blocks) {
    b.draw(y);
    y += b.h + b.gapAfter;
  }
  if (fine) fine.draw(bottomLimit + 36);

  // rodapé
  ctx.save();
  ctx.fillStyle = theme.text;
  ctx.globalAlpha = 0.92;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(800, 36);
  ctx.fillText(footer.toUpperCase(), SHARE_W / 2, SHARE_H - 250);
  ctx.restore();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Não foi possível gerar a imagem'))), 'image/png');
  });
}

// ---------- compartilhar / baixar ----------

export type ShareResult = 'shared' | 'downloaded' | 'cancelled';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** O navegador consegue compartilhar arquivos pelo menu nativo? (comum em celulares) */
export function canShareFiles(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
    return navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/** Abre o menu nativo de compartilhar com a imagem; se não for possível, baixa o arquivo. */
export async function shareOrDownload(blob: Blob, filename: string, text: string): Promise<ShareResult> {
  const file = new File([blob], filename, { type: 'image/png' });
  if (canShareFiles() && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Meu Ano em Livros', text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // qualquer outra falha: cai no download
    }
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}
