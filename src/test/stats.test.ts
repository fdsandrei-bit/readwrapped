import { describe, expect, it } from 'vitest';
import type { BookEntry } from '../types';
import { ageNote, compareToBenchmark, computeStats, dayOfYear, daysInYear, pickBadge, topBy, yearsWithBooks } from '../lib/stats';

let n = 0;
function book(over: Partial<BookEntry> = {}): BookEntry {
  n += 1;
  return {
    id: `b${n}`,
    workKey: null,
    editionKey: null,
    isbn13: null,
    title: `Livro ${n}`,
    author: 'Autor A',
    publisher: 'Editora X',
    publishYear: 2020,
    language: 'por',
    coverUrl: null,
    pages: 300,
    pagesSource: 'edition',
    category: 'Romance',
    startDate: null,
    finishDate: '2026-03-10',
    source: 'edition_picked',
    ...over,
  };
}

const D = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

describe('datas', () => {
  it('conta o dia do ano incluindo o próprio dia', () => {
    expect(dayOfYear(D('2026-01-01'))).toBe(1);
    expect(dayOfYear(D('2026-12-31'))).toBe(365);
    expect(dayOfYear(D('2028-12-31'))).toBe(366);
  });
  it('reconhece ano bissexto', () => {
    expect(daysInYear(2028)).toBe(366);
    expect(daysInYear(2100)).toBe(365);
    expect(daysInYear(2000)).toBe(366);
  });
});

describe('computeStats com um único livro (primeiro resultado do usuário)', () => {
  const today = D('2026-12-22');
  const s = computeStats([book({ pages: 300 })], 2026, today);

  it('calcula totais e média por dia', () => {
    expect(s.totalBooks).toBe(1);
    expect(s.totalPages).toBe(300);
    expect(s.daysElapsed).toBe(356);
    expect(s.pagesPerDay).toBeCloseTo(300 / 356, 5);
  });
  it('marca a projeção como pouco confiável, mas nunca abaixo do já lido', () => {
    expect(s.projection.level).toBe('low_data');
    expect(s.projection.books).toBeGreaterThanOrEqual(1);
    expect(s.projection.pages).toBeGreaterThanOrEqual(300);
  });
  it('preenche os destaques com o único livro', () => {
    expect(s.topCategory).toEqual({ name: 'Romance', count: 1 });
    expect(s.topAuthor?.name).toBe('Autor A');
    expect(s.topPublisher?.name).toBe('Editora X');
  });
});

describe('computeStats com vários livros', () => {
  const today = D('2026-07-01');
  const books = [
    book({ finishDate: '2026-01-15', pages: 200, category: 'Fantasia', author: 'A' }),
    book({ finishDate: '2026-02-20', pages: 400, category: 'Fantasia', author: 'B' }),
    book({ finishDate: '2026-05-05', pages: 300, category: 'História', author: 'A', publisher: null }),
    book({ finishDate: '2025-12-30', pages: 999 }), // outro ano: não entra
  ];
  const s = computeStats(books, 2026, today);

  it('filtra pelo ano de término', () => {
    expect(s.totalBooks).toBe(3);
    expect(s.totalPages).toBe(900);
  });
  it('projeta pelo ritmo atual', () => {
    expect(s.projection.level).toBe('ok');
    const perDay = 900 / s.daysElapsed;
    expect(s.projection.pages).toBe(Math.round(900 + perDay * s.daysRemaining));
    expect(s.projection.books).toBe(Math.round((s.projection.pages as number) / 300));
  });
  it('acha categoria e autor mais frequentes e ignora editora vazia', () => {
    expect(s.topCategory).toEqual({ name: 'Fantasia', count: 2 });
    expect(s.topAuthor).toEqual({ name: 'A', count: 2 });
    expect(s.topPublisher).toEqual({ name: 'Editora X', count: 2 });
  });
  it('conta meses distintos', () => {
    expect(s.monthsWithBooks).toBe(3);
  });
});

describe('projeção em casos de borda', () => {
  it('é cedo demais para projetar nos primeiros 30 dias', () => {
    const s = computeStats([book({ finishDate: '2026-01-05' })], 2026, D('2026-01-10'));
    expect(s.projection).toEqual({ level: 'too_early', pages: null, books: null });
  });
  it('ano passado vira "fechado" com o total real', () => {
    const s = computeStats([book({ finishDate: '2025-06-01', pages: 250 })], 2025, D('2026-12-22'));
    expect(s.projection).toEqual({ level: 'closed', pages: 250, books: 1 });
    expect(s.daysElapsed).toBe(365);
    expect(s.daysRemaining).toBe(0);
  });
  it('ano sem livros não quebra', () => {
    const s = computeStats([], 2026, D('2026-12-22'));
    expect(s.totalBooks).toBe(0);
    expect(s.pagesPerDay).toBe(0);
    expect(s.topCategory).toBeNull();
  });
});

describe('compareToBenchmark', () => {
  it('compara com o esperado até o dia', () => {
    const c = compareToBenchmark(6, 182.5, 365, 12); // esperado: 6
    expect(c.expectedSoFar).toBeCloseTo(6);
    expect(c.direction).toBe('equal');
    expect(compareToBenchmark(9, 182.5, 365, 12).direction).toBe('above');
    expect(compareToBenchmark(3, 182.5, 365, 12).diffPercent).toBeCloseTo(-50);
  });
  it('não devolve percentual quando o esperado é zero', () => {
    expect(compareToBenchmark(3, 100, 365, 0)).toEqual({ expectedSoFar: 0, diffPercent: null, direction: null });
  });
});

describe('ageNote', () => {
  it('segue as regras qualitativas', () => {
    expect(ageNote(15)).toMatch(/lê mais/);
    expect(ageNote(60)).toMatch(/cair/);
    expect(ageNote(30)).toMatch(/25–49/);
    expect(ageNote(null)).toMatch(/25–49/);
  });
});

describe('pickBadge', () => {
  const today = D('2026-07-01');
  it('Voraz quando a projeção dobra o benchmark do Brasil', () => {
    const many = Array.from({ length: 20 }, (_, i) => book({ finishDate: `2026-0${(i % 6) + 1}-10` }));
    expect(pickBadge(computeStats(many, 2026, today), 4.36).id).toBe('voraz');
  });
  it('Constante com livros em 10 meses ou mais (ano fechado)', () => {
    const months = Array.from({ length: 10 }, (_, i) => book({ finishDate: `2025-${String(i + 1).padStart(2, '0')}-10` }));
    expect(pickBadge(computeStats(months, 2025, today), 100).id).toBe('constante');
  });
  it('Fim de semana quando a maioria termina sábado/domingo (mín. 3 livros)', () => {
    const sat = ['2026-01-03', '2026-01-10', '2026-01-17']; // sábados
    const s = computeStats(sat.map((d) => book({ finishDate: d })), 2026, D('2026-01-20'));
    expect(pickBadge(s, 100).id).toBe('fim_de_semana');
  });
  it('Casual com um único livro', () => {
    expect(pickBadge(computeStats([book()], 2026, today), 100).id).toBe('casual');
  });
});

describe('helpers', () => {
  it('topBy desempata pelo primeiro que apareceu', () => {
    const list = [book({ author: 'X' }), book({ author: 'Y' })];
    expect(topBy(list, (b) => b.author)?.name).toBe('X');
  });
  it('yearsWithBooks ordena do mais recente ao mais antigo', () => {
    expect(yearsWithBooks([book({ finishDate: '2024-01-01' }), book({ finishDate: '2026-01-01' }), book({ finishDate: '2024-05-01' })])).toEqual([2026, 2024]);
  });
});
