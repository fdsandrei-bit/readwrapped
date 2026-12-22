import type { Edition, PagesSource } from '../types';

const MIN_PAGES = 1;
const MAX_PAGES = 5000;

export function validPages(n: unknown): number | null {
  const v = typeof n === 'string' ? parseInt(n, 10) : typeof n === 'number' ? Math.round(n) : NaN;
  return Number.isFinite(v) && v >= MIN_PAGES && v <= MAX_PAGES ? v : null;
}

/** Mediana de páginas entre as edições que informam a contagem. */
export function medianPages(editions: Pick<Edition, 'pages'>[]): number | null {
  const nums = editions.map((e) => e.pages).filter((p): p is number => p !== null && p > 0).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : Math.round((nums[mid - 1] + nums[mid]) / 2);
}

export interface ResolvedPages {
  pages: number | null;
  source: PagesSource | null;
  estimated: boolean;
}

/**
 * Cascata de páginas:
 * 1) páginas da própria edição (Open Library ou BrasilAPI, já mescladas na edição)
 * 2) mediana das edições da obra, tratada como ESTIMATIVA
 * 3) nenhuma — o usuário precisa informar
 */
export function resolvePages(edition: Pick<Edition, 'pages' | 'pagesSource'>, workMedian: number | null): ResolvedPages {
  const own = validPages(edition.pages);
  if (own !== null) return { pages: own, source: edition.pagesSource ?? 'edition', estimated: false };
  const median = validPages(workMedian);
  if (median !== null) return { pages: median, source: 'work_median', estimated: true };
  return { pages: null, source: null, estimated: false };
}
