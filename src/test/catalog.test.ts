import { describe, expect, it } from 'vitest';
import type { Edition } from '../types';
import { deriveCategory } from '../lib/category';
import { filterByLanguage, groupEditions } from '../lib/editions';
import { isbn10to13, normalizePublisher } from '../lib/normalize';
import { medianPages, resolvePages, validPages } from '../lib/pages';

function ed(over: Partial<Edition> = {}): Edition {
  return {
    key: 'OL1M',
    workKey: 'OL1W',
    title: 'Dom Casmurro',
    publisher: 'Editora Rocco Ltda.',
    publishYear: 2010,
    language: 'por',
    format: null,
    isbn13: null,
    pages: null,
    pagesSource: null,
    coverUrl: null,
    confirmedBy: 'open-library',
    ...over,
  };
}

describe('normalizePublisher', () => {
  it('remove acento, pontuação e palavras genéricas', () => {
    expect(normalizePublisher('Editora Rocco Ltda.')).toBe('rocco');
    expect(normalizePublisher('ROCCO')).toBe('rocco');
    expect(normalizePublisher('Intrínseca')).toBe('intrinseca');
    expect(normalizePublisher('DarkSide Books')).toBe('darkside');
    expect(normalizePublisher('Companhia das Letras')).toBe('companhia das letras');
  });
  it('não devolve vazio quando só há palavras genéricas', () => {
    expect(normalizePublisher('Editora')).toBe('editora');
  });
});

describe('isbn10to13', () => {
  it('converte um ISBN-10 válido', () => {
    expect(isbn10to13('0-306-40615-2')).toBe('9780306406157');
  });
  it('rejeita tamanho inválido', () => {
    expect(isbn10to13('123')).toBeNull();
  });
});

describe('deriveCategory', () => {
  it('usa a primeira regra que casar', () => {
    expect(deriveCategory(['Fiction', 'Science fiction'])).toBe('Ficção Científica');
    expect(deriveCategory(['Fantasy fiction'])).toBe('Fantasia');
    expect(deriveCategory(['Brazilian fiction'])).toBe('Ficção e Literatura');
    expect(deriveCategory(['Self-help', 'Habits'])).toBe('Autoajuda e Desenvolvimento');
  });
  it('não confunde "historical" com História', () => {
    expect(deriveCategory(['Historical fiction'])).toBe('Ficção e Literatura');
    expect(deriveCategory(['World history'])).toBe('História');
  });
  it('aceita termos em português com acento', () => {
    expect(deriveCategory(['Ficção científica brasileira'])).toBe('Ficção Científica');
  });
  it('cai em Outros sem assuntos', () => {
    expect(deriveCategory([])).toBe('Outros');
    expect(deriveCategory(['Cooking'])).toBe('Outros');
  });
});

describe('groupEditions', () => {
  const list = [
    ed({ key: 'A', publisher: 'Editora Rocco Ltda.', publishYear: 2005 }),
    ed({ key: 'B', publisher: 'Rocco', publishYear: 2018, pages: 300, pagesSource: 'edition' }),
    ed({ key: 'C', publisher: 'Companhia das Letras', publishYear: 2020 }),
    ed({ key: 'D', publisher: 'Penguin', publishYear: 2022, language: 'eng', pages: 250, pagesSource: 'edition' }),
    ed({ key: 'E', publisher: null, publishYear: 2023 }),
    ed({ key: 'F', title: '  ', publisher: 'Zeta' }),
  ];
  const groups = groupEditions(list);

  it('agrupa variações do mesmo nome e descarta edição sem título', () => {
    const rocco = groups.find((g) => g.id === 'rocco');
    expect(rocco?.editions.map((e) => e.key)).toEqual(['B', 'A']); // ano decrescente
    expect(groups.some((g) => g.id === 'zeta')).toBe(false);
  });
  it('ordena: português, com páginas, CBL, ano; sem editora por último', () => {
    expect(groups[0].id).toBe('rocco'); // português + páginas
    expect(groups[groups.length - 1].publisher).toBe('Editora não informada');
    expect(groups.findIndex((g) => g.id === 'penguin')).toBeGreaterThan(groups.findIndex((g) => g.id === 'companhia das letras'));
  });
  it('filtra por idioma, mas mostra tudo se a obra não tem português', () => {
    expect(filterByLanguage(list, false).some((e) => e.language === 'eng')).toBe(false);
    expect(filterByLanguage(list, true).some((e) => e.language === 'eng')).toBe(true);
    const onlyEn = [ed({ language: 'eng' })];
    expect(filterByLanguage(onlyEn, false)).toHaveLength(1);
  });
});

describe('páginas', () => {
  it('valida limites', () => {
    expect(validPages(0)).toBeNull();
    expect(validPages(99999)).toBeNull();
    expect(validPages('320')).toBe(320);
    expect(validPages(null)).toBeNull();
  });
  it('mediana ignora edições sem páginas', () => {
    expect(medianPages([{ pages: 100 }, { pages: null }, { pages: 300 }, { pages: 200 }])).toBe(200);
    expect(medianPages([{ pages: 100 }, { pages: 300 }])).toBe(200);
    expect(medianPages([{ pages: null }])).toBeNull();
  });
  it('cascata: edição > estimativa da obra > manual', () => {
    expect(resolvePages({ pages: 320, pagesSource: 'brasilapi' }, 250)).toEqual({ pages: 320, source: 'brasilapi', estimated: false });
    expect(resolvePages({ pages: null, pagesSource: null }, 250)).toEqual({ pages: 250, source: 'work_median', estimated: true });
    expect(resolvePages({ pages: null, pagesSource: null }, null)).toEqual({ pages: null, source: null, estimated: false });
  });
});
