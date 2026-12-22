import type { BookEntry } from '../types';

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toISODate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function daysInYear(year: number): number {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
}

/** Dia do ano, contando o próprio dia (1 de janeiro = 1). */
export function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 1);
  const ms = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - start.getTime();
  return Math.round(ms / 86_400_000) + 1;
}

export function booksOfYear(books: BookEntry[], year: number): BookEntry[] {
  return books.filter((b) => parseISODate(b.finishDate).getFullYear() === year);
}

export function yearsWithBooks(books: BookEntry[]): number[] {
  return [...new Set(books.map((b) => parseISODate(b.finishDate).getFullYear()))].sort((a, b) => b - a);
}

export interface TopItem {
  name: string;
  count: number;
}

/** Valor mais frequente; em empate, vence o que apareceu primeiro (livros ordenados por data de término). */
export function topBy(books: BookEntry[], pick: (b: BookEntry) => string | null): TopItem | null {
  const counts = new Map<string, number>();
  for (const b of books) {
    const v = pick(b)?.trim();
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let best: TopItem | null = null;
  for (const [name, count] of counts) {
    if (!best || count > best.count) best = { name, count };
  }
  return best;
}

export type ProjectionLevel = 'closed' | 'too_early' | 'low_data' | 'ok';

export interface Projection {
  level: ProjectionLevel;
  /** null quando ainda é cedo demais para projetar. */
  pages: number | null;
  books: number | null;
}

export interface Stats {
  year: number;
  totalBooks: number;
  totalPages: number;
  daysElapsed: number;
  daysRemaining: number;
  daysInYear: number;
  pagesPerDay: number;
  topCategory: TopItem | null;
  topAuthor: TopItem | null;
  topPublisher: TopItem | null;
  projection: Projection;
  monthsWithBooks: number;
  weekendMajority: boolean;
  estimatedPagesBooks: number; // livros com páginas estimadas ou informadas à mão
}

const FALLBACK_PAGES_PER_BOOK = 300;
const MIN_DAYS_FOR_PROJECTION = 30;

export function computeStats(allBooks: BookEntry[], year: number, today: Date): Stats {
  const books = booksOfYear(allBooks, year).sort((a, b) => a.finishDate.localeCompare(b.finishDate));
  const currentYear = today.getFullYear();
  const total = daysInYear(year);

  let daysElapsed: number;
  if (year < currentYear) daysElapsed = total;
  else if (year > currentYear) daysElapsed = 1;
  else daysElapsed = Math.max(1, dayOfYear(today));
  const daysRemaining = Math.max(0, total - daysElapsed);

  const totalBooks = books.length;
  const totalPages = books.reduce((sum, b) => sum + b.pages, 0);
  const pagesPerDay = totalPages / daysElapsed;

  const avgPagesPerBook = totalBooks > 0 ? totalPages / totalBooks : FALLBACK_PAGES_PER_BOOK;
  const projectedPages = Math.round(totalPages + pagesPerDay * daysRemaining);
  const projectedBooks = Math.round(projectedPages / avgPagesPerBook);

  let projection: Projection;
  if (year < currentYear) {
    projection = { level: 'closed', pages: totalPages, books: totalBooks };
  } else if (daysElapsed < MIN_DAYS_FOR_PROJECTION) {
    projection = { level: 'too_early', pages: null, books: null };
  } else {
    projection = { level: totalBooks < 2 ? 'low_data' : 'ok', pages: projectedPages, books: Math.max(projectedBooks, totalBooks) };
  }

  const months = new Set(books.map((b) => parseISODate(b.finishDate).getMonth()));
  const weekendCount = books.filter((b) => {
    const dow = parseISODate(b.finishDate).getDay();
    return dow === 0 || dow === 6;
  }).length;

  return {
    year,
    totalBooks,
    totalPages,
    daysElapsed,
    daysRemaining,
    daysInYear: total,
    pagesPerDay,
    topCategory: topBy(books, (b) => b.category),
    topAuthor: topBy(books, (b) => b.author),
    topPublisher: topBy(books, (b) => b.publisher),
    projection,
    monthsWithBooks: months.size,
    weekendMajority: totalBooks >= 3 && weekendCount * 2 > totalBooks,
    estimatedPagesBooks: books.filter((b) => b.pagesSource === 'work_median' || b.pagesSource === 'manual').length,
  };
}

export interface BenchmarkComparison {
  expectedSoFar: number;
  /** null quando não dá para comparar (benchmark esperado zerado). */
  diffPercent: number | null;
  direction: 'above' | 'below' | 'equal' | null;
}

export function compareToBenchmark(totalBooks: number, daysElapsed: number, yearLength: number, annualBenchmark: number): BenchmarkComparison {
  const expectedSoFar = annualBenchmark * (daysElapsed / yearLength);
  if (!(expectedSoFar > 0)) return { expectedSoFar: 0, diffPercent: null, direction: null };
  const diffPercent = ((totalBooks - expectedSoFar) / expectedSoFar) * 100;
  const rounded = Math.round(diffPercent);
  return { expectedSoFar, diffPercent, direction: rounded > 0 ? 'above' : rounded < 0 ? 'below' : 'equal' };
}

export function ageNote(age: number | null | undefined): string {
  if (age !== null && age !== undefined && age >= 11 && age <= 17) {
    return 'Você está numa faixa etária que, no Brasil, lê mais que a média geral.';
  }
  if (age !== null && age !== undefined && age >= 50) {
    return 'A leitura tende a cair nessa faixa etária no Brasil — manter o ritmo já é um destaque.';
  }
  return 'Você está na faixa mais comum de leitores no Brasil (25–49 anos).';
}

export type BadgeId = 'voraz' | 'constante' | 'fim_de_semana' | 'casual';

export interface Badge {
  id: BadgeId;
  label: string;
  description: string;
}

export function pickBadge(stats: Stats, brazilAnnualBenchmark: number): Badge {
  const endOfYearBooks = stats.projection.level === 'ok' || stats.projection.level === 'closed' ? stats.projection.books : null;
  if (endOfYearBooks !== null && endOfYearBooks >= 2 * brazilAnnualBenchmark) {
    return { id: 'voraz', label: 'Leitor Voraz', description: 'Seu ritmo é mais que o dobro da referência do Brasil.' };
  }
  if (stats.monthsWithBooks >= 10) {
    return { id: 'constante', label: 'Leitor Constante', description: 'Você terminou livros em 10 meses ou mais do ano.' };
  }
  if (stats.weekendMajority) {
    return { id: 'fim_de_semana', label: 'Leitor de Fim de Semana', description: 'A maioria dos seus livros terminou num sábado ou domingo.' };
  }
  return { id: 'casual', label: 'Leitor Casual', description: 'Cada livro conta. Continue registrando para o retrato ficar mais completo.' };
}

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const fmtInt = (n: number) => nf0.format(n);
export const fmtDec = (n: number) => nf1.format(n);

export function fmtDateBR(iso: string): string {
  const d = parseISODate(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
}
