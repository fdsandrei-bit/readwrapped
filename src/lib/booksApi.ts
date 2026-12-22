import type { ConfirmedBy, Edition, Work } from '../types';
import { cacheGet, cacheSet, DAY_MS } from './cache';
import { cleanIsbn, isbn10to13 } from './normalize';
import { medianPages, validPages } from './pages';

/**
 * Camada de dados de livros. Fontes (gratuitas, sem chave):
 *  - Open Library: busca de obras e lista de edições
 *  - BrasilAPI: confirmação por ISBN (consulta CBL, Mercado Editorial, Open Library e Google Books)
 * Os formatos de resposta seguem a documentação das APIs; os parsers são defensivos e ignoram campos ausentes.
 */
const OPEN_LIBRARY = 'https://openlibrary.org';
const BRASIL_API = 'https://brasilapi.com.br/api/isbn/v1';
const TIMEOUT_MS = 6000;

export class ApiError extends Error {
  constructor(public kind: 'network' | 'timeout' | 'http' | 'parse', message: string) {
    super(message);
  }
}

export interface Deps {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function fetchJson(url: string, deps: Deps = {}): Promise<unknown> {
  const f = deps.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? TIMEOUT_MS);
  try {
    const res = await f(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new ApiError('http', `HTTP ${res.status}`);
    try {
      return await res.json();
    } catch {
      throw new ApiError('parse', 'Resposta inválida');
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e instanceof DOMException && e.name === 'AbortError') throw new ApiError('timeout', 'Tempo esgotado');
    throw new ApiError('network', e instanceof Error ? e.message : 'Falha de rede');
  } finally {
    clearTimeout(timer);
  }
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const asStr = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const firstStr = (v: unknown): string | null => {
  const direct = asStr(v);
  if (direct) return direct;
  for (const item of asArray(v)) {
    const s = asStr(item);
    if (s) return s;
  }
  return null;
};
const yearFrom = (v: unknown): number | null => {
  const m = typeof v === 'string' || typeof v === 'number' ? /(\d{4})/.exec(String(v)) : null;
  return m ? Number(m[1]) : null;
};

// ---------- parsers (puros, testáveis) ----------

export function parseSearch(json: unknown): Work[] {
  if (!isObj(json)) return [];
  const works: Work[] = [];
  for (const raw of asArray(json.docs)) {
    if (!isObj(raw)) continue;
    const key = asStr(raw.key)?.replace('/works/', '');
    const title = asStr(raw.title);
    if (!key || !title) continue;
    works.push({
      key,
      title,
      authors: asArray(raw.author_name).map(asStr).filter((a): a is string => !!a),
      firstPublishYear: typeof raw.first_publish_year === 'number' ? raw.first_publish_year : null,
      subjects: asArray(raw.subject).map(asStr).filter((s): s is string => !!s).slice(0, 40),
      coverId: typeof raw.cover_i === 'number' && raw.cover_i > 0 ? raw.cover_i : null,
      editionCount: typeof raw.edition_count === 'number' ? raw.edition_count : 0,
      pagesMedian: validPages(raw.number_of_pages_median),
    });
  }
  return works;
}

export function coverUrlForId(coverId: number | null, size: 'S' | 'M' | 'L' = 'M'): string | null {
  return coverId && coverId > 0 ? `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg` : null;
}

export function parseEditions(json: unknown, workKey: string): Edition[] {
  if (!isObj(json)) return [];
  const out: Edition[] = [];
  for (const raw of asArray(json.entries)) {
    if (!isObj(raw)) continue;
    const key = asStr(raw.key)?.replace('/books/', '');
    const title = asStr(raw.title);
    if (!key || !title) continue;

    const isbn13 = firstStr(raw.isbn_13)?.replace(/[^0-9]/g, '') || null;
    const isbn10 = firstStr(raw.isbn_10);
    const isbn = isbn13 && isbn13.length === 13 ? isbn13 : isbn10 ? isbn10to13(isbn10) : null;

    const langKey = isObj(asArray(raw.languages)[0]) ? asStr((asArray(raw.languages)[0] as Json).key) : null;
    const pages = validPages(raw.number_of_pages);
    const coverId = asArray(raw.covers).find((c): c is number => typeof c === 'number' && c > 0) ?? null;

    out.push({
      key,
      workKey,
      title,
      publisher: firstStr(raw.publishers),
      publishYear: yearFrom(raw.publish_date),
      language: langKey ? langKey.replace('/languages/', '') : null,
      format: asStr(raw.physical_format),
      isbn13: isbn,
      pages,
      pagesSource: pages !== null ? 'edition' : null,
      coverUrl: coverUrlForId(coverId) ?? (isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg` : null),
      confirmedBy: 'open-library',
    });
  }
  return out;
}

export interface BrasilApiBook {
  publisher: string | null;
  pages: number | null;
  year: number | null;
  format: string | null;
  coverUrl: string | null;
  provider: ConfirmedBy;
}

const PROVIDERS: ConfirmedBy[] = ['cbl', 'mercado-editorial', 'open-library', 'google-books'];

export function parseBrasilApi(json: unknown): BrasilApiBook | null {
  if (!isObj(json)) return null;
  const provider = (PROVIDERS as string[]).includes(String(json.provider)) ? (json.provider as ConfirmedBy) : 'none';
  const book: BrasilApiBook = {
    publisher: asStr(json.publisher),
    pages: validPages(json.page_count ?? json.pageCount),
    year: yearFrom(json.year),
    format: asStr(json.format),
    coverUrl: asStr(json.cover_url),
    provider,
  };
  return book.publisher || book.pages ? book : null;
}

/** Mescla a resposta da BrasilAPI na edição. Se vier da CBL, o dado dela prevalece em caso de divergência. */
export function mergeConfirmation(edition: Edition, br: BrasilApiBook): Edition {
  const cbl = br.provider === 'cbl';
  const next: Edition = { ...edition, confirmedBy: br.provider === 'none' ? edition.confirmedBy : br.provider };
  if (br.publisher && (cbl || !edition.publisher)) next.publisher = br.publisher;
  if (br.pages !== null && (cbl || edition.pages === null)) {
    next.pages = br.pages;
    next.pagesSource = 'brasilapi';
  }
  if (br.year !== null && edition.publishYear === null) next.publishYear = br.year;
  if (br.format && !edition.format) next.format = br.format;
  if (br.coverUrl && !edition.coverUrl) next.coverUrl = br.coverUrl;
  return next;
}

// ---------- chamadas ----------

const SEARCH_TTL = 7 * DAY_MS;
const EDITIONS_TTL = 30 * DAY_MS;
const ISBN_TTL = 90 * DAY_MS;

export async function searchWorks(query: string, deps: Deps = {}): Promise<Work[]> {
  const q = query.trim().toLowerCase();
  const cacheKey = `search:${q}`;
  const cached = cacheGet<Work[]>(cacheKey, SEARCH_TTL);
  if (cached) return cached;

  const fields = 'key,title,author_name,first_publish_year,edition_count,cover_i,subject,number_of_pages_median';
  const url = `${OPEN_LIBRARY}/search.json?q=${encodeURIComponent(q)}&lang=por&limit=10&fields=${fields}`;
  const works = parseSearch(await fetchJson(url, deps));
  if (works.length > 0) cacheSet(cacheKey, works);
  return works;
}

export async function listEditions(workKey: string, deps: Deps = {}): Promise<Edition[]> {
  const cacheKey = `editions:${workKey}`;
  const cached = cacheGet<Edition[]>(cacheKey, EDITIONS_TTL);
  if (cached) return cached;

  const pageSize = 100;
  const maxPages = 3;
  const all: Edition[] = [];
  for (let page = 0; page < maxPages; page++) {
    const url = `${OPEN_LIBRARY}/works/${workKey}/editions.json?limit=${pageSize}&offset=${page * pageSize}`;
    const json = await fetchJson(url, deps);
    const batch = parseEditions(json, workKey);
    all.push(...batch);
    const total = isObj(json) && typeof json.size === 'number' ? json.size : 0;
    if ((page + 1) * pageSize >= total) break;
  }
  if (all.length > 0) cacheSet(cacheKey, all);
  return all;
}

/** Confirma a edição por ISBN na BrasilAPI. Nunca lança: em qualquer falha devolve a edição original. */
export async function confirmEdition(edition: Edition, deps: Deps = {}): Promise<Edition> {
  if (!edition.isbn13) return edition;
  const isbn = cleanIsbn(edition.isbn13);
  const cacheKey = `isbn:${isbn}`;
  let br = cacheGet<BrasilApiBook | { none: true }>(cacheKey, ISBN_TTL);
  if (!br) {
    try {
      const parsed = parseBrasilApi(await fetchJson(`${BRASIL_API}/${isbn}`, deps));
      br = parsed ?? { none: true };
      cacheSet(cacheKey, br);
    } catch {
      return edition; // sem cache de falha: pode funcionar na próxima tentativa
    }
  }
  return 'none' in br ? edition : mergeConfirmation(edition, br);
}

/** Mediana de páginas da obra: usa a das edições; se não houver, a da busca. */
export function workPagesMedian(editions: Edition[], work: Work | null): number | null {
  return medianPages(editions) ?? work?.pagesMedian ?? null;
}

/** Executa tarefas com no máximo `limit` em paralelo. */
export async function runPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length > 0) {
      const item = queue.shift() as T;
      await task(item);
    }
  });
  await Promise.all(workers);
}
