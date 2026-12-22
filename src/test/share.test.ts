import { describe, expect, it } from 'vitest';
import { getBenchmark } from '../data/benchmarks';
import { coverGridColumns, coversForDisplay, MAX_COVER_TILES, THEMES, themeGradientCss, themeOf, wrapLines, type CoverItem } from '../lib/share';
import { buildSlides, coverItems, type SlideInput } from '../lib/slides';
import { computeStats, pickBadge } from '../lib/stats';
import type { BookEntry, Profile } from '../types';

let n = 0;
function book(over: Partial<BookEntry> = {}): BookEntry {
  n += 1;
  return {
    id: `b${n}`, workKey: null, editionKey: null, isbn13: null, title: `Livro ${n}`, author: 'Autora', publisher: 'Editora X',
    publishYear: 2020, language: 'por', coverUrl: `https://covers.example/${n}.jpg`, pages: 300, pagesSource: 'edition',
    category: 'Romance', startDate: null, finishDate: '2026-03-10', source: 'edition_picked', ...over,
  };
}

const profile: Profile = { name: 'Ana', age: 34, countryCode: 'BR', createdAt: '2026-01-01' };
const today = new Date(2026, 11, 22);

function input(books: BookEntry[], favorite: BookEntry | null = null): SlideInput {
  const stats = computeStats(books, 2026, today);
  const brazil = getBenchmark('BR')!;
  return { profile, yearBooks: books, stats, nowYear: 2026, brazil, compare: getBenchmark('FR')!, badge: pickBadge(stats, brazil.avgBooksPerYear), favorite };
}

describe('grade de capas', () => {
  it('usa mais colunas conforme há mais livros', () => {
    expect([1, 2, 3, 6, 7, 12, 13, 20, 21, 30, 31, 42, 43, 100].map(coverGridColumns)).toEqual([1, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8]);
  });
  it('mostra todas as capas até o limite', () => {
    const covers: CoverItem[] = Array.from({ length: MAX_COVER_TILES }, (_, i) => ({ url: null, title: `L${i}` }));
    expect(coversForDisplay(covers)).toHaveLength(MAX_COVER_TILES);
    expect(coversForDisplay(covers).some((c) => c.more)).toBe(false);
  });
  it('acima do limite, o excedente vira um tile "+N" sem perder a contagem', () => {
    const covers: CoverItem[] = Array.from({ length: 60 }, (_, i) => ({ url: null, title: `L${i}` }));
    const shown = coversForDisplay(covers);
    expect(shown).toHaveLength(MAX_COVER_TILES);
    const more = shown[shown.length - 1].more as number;
    expect(shown.length - 1 + more).toBe(60);
  });
});

describe('wrapLines', () => {
  const measure = (s: string) => s.length * 10;
  it('quebra por palavras dentro da largura', () => {
    expect(wrapLines(measure, 'um dois tres quatro', 90)).toEqual(['um dois', 'tres', 'quatro']);
  });
  it('parte palavras maiores que a linha', () => {
    expect(wrapLines(measure, 'supercalifragilistico', 80)).toEqual(['supercal', 'ifragili', 'stico']);
  });
  it('texto vazio não gera linhas', () => {
    expect(wrapLines(measure, '   ', 100)).toEqual([]);
  });
});

describe('temas', () => {
  it('todos os temas usados pelos cartões existem', () => {
    const slides = buildSlides(input([book()]));
    for (const s of slides) expect(THEMES[s.theme], `tema ${s.theme}`).toBeDefined();
  });
  it('tema desconhecido cai em roxo; gradiente CSS é gerado', () => {
    expect(themeOf('nope')).toBe(THEMES.purple);
    expect(themeGradientCss('purple')).toContain('#5b21b6');
  });
});

describe('buildSlides', () => {
  it('gera os 9 cartões na ordem esperada, com o livro favorito por último', () => {
    const ids = buildSlides(input([book()])).map((s) => s.id);
    expect(ids).toEqual(['total', 'pace', 'highlights', 'projection', 'brazil', 'country', 'age', 'badge', 'favoriteBook']);
  });

  it('o primeiro cartão mostra as capas de TODOS os livros do ano, na ordem de término', () => {
    const books = [book({ finishDate: '2026-05-01', title: 'B' }), book({ finishDate: '2026-01-01', title: 'A' }), book({ finishDate: '2026-03-01', title: 'C' })];
    const total = buildSlides(input(books))[0];
    expect(total.model.covers?.map((c) => c.title)).toEqual(['A', 'C', 'B']);
    expect(total.model.big).toBe('3');
    expect(coverItems(books)).toHaveLength(3);
  });

  it('um único livro funciona em todos os cartões', () => {
    const slides = buildSlides(input([book()]));
    const total = slides[0];
    expect(total.model.big).toBe('1');
    expect(total.model.text).toBe('livro');
    expect(total.model.covers).toHaveLength(1);
    expect(slides.every((s) => s.model.eyebrow.length > 0)).toBe(true);
  });

  it('livro favorito escolhido vira o cartão compartilhável com a capa em destaque', () => {
    const fav = book({ title: 'O Escolhido', author: 'Fulana', publisher: 'Rocco' });
    const s = (() => { const a = buildSlides(input([book(), fav], fav)); return a[a.length - 1]; })();
    expect(s.shareable).toBe(true);
    expect(s.model.hero).toEqual({ url: fav.coverUrl, title: 'O Escolhido', subtitle: 'Fulana · Rocco' });
  });

  it('sem favorito, o cartão pede a escolha e não pode ser compartilhado ainda', () => {
    const s = (() => { const a = buildSlides(input([book(), book()], null)); return a[a.length - 1]; })();
    expect(s.shareable).toBe(false);
    expect(s.shareHint).toMatch(/Escolha um livro/);
    expect(s.model.hero).toBeUndefined();
  });

  it('comparação cita o país escolhido e a fonte', () => {
    const country = buildSlides(input([book()])).find((s) => s.id === 'country')!;
    expect(country.model.eyebrow).toBe('Comparado à França');
    expect(country.model.text).toContain('um leitor da França');
    expect(country.model.fine).toContain('Ipsos');
  });

  it('usa artigo e preposição corretos em cada país', () => {
    const us = { ...input([book()]), compare: getBenchmark('US')! };
    const slide = buildSlides(us).find((s) => s.id === 'country')!;
    expect(slide.model.eyebrow).toBe('Comparado aos Estados Unidos');
    expect(slide.model.text).toContain('um leitor dos Estados Unidos');
    const pt = buildSlides({ ...input([book()]), compare: getBenchmark('PT')! }).find((s) => s.id === 'country')!;
    expect(pt.model.eyebrow).toBe('Comparado a Portugal');
    expect(buildSlides(input([book()])).find((s) => s.id === 'brazil')!.model.eyebrow).toBe('Comparado ao Brasil');
  });
});
