import { describe, expect, it, vi } from 'vitest';
import type { Edition } from '../types';
import {
  ApiError,
  confirmEdition,
  listEditions,
  mergeConfirmation,
  parseBrasilApi,
  parseEditions,
  parseSearch,
  runPool,
  searchWorks,
} from '../lib/booksApi';
import { clearAllAppData } from '../lib/cache';

const jsonResponse = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

const searchBody = {
  numFound: 2,
  docs: [
    { key: '/works/OL1W', title: 'Dom Casmurro', author_name: ['Machado de Assis'], first_publish_year: 1899, edition_count: 40, cover_i: 123, subject: ['Fiction', 'Brazilian fiction'], number_of_pages_median: 256 },
    { title: 'sem chave' },
  ],
};

const editionsBody = {
  size: 3,
  entries: [
    { key: '/books/OL10M', title: 'Dom Casmurro', publishers: ['Principis'], publish_date: 'May 2019', number_of_pages: 208, isbn_13: ['9786555522242'], languages: [{ key: '/languages/por' }], physical_format: 'Paperback', covers: [555] },
    { key: '/books/OL11M', title: 'Dom Casmurro', publishers: ['Ática'], publish_date: '1999', isbn_10: ['0306406152'], languages: [{ key: '/languages/por' }] },
    { key: '/books/OL12M', title: 'Dom Casmurro' },
    { title: 'sem chave' },
  ],
};

describe('parsers', () => {
  it('parseSearch lê obras e ignora docs inválidos', () => {
    const works = parseSearch(searchBody);
    expect(works).toHaveLength(1);
    expect(works[0]).toMatchObject({ key: 'OL1W', authors: ['Machado de Assis'], coverId: 123, pagesMedian: 256, editionCount: 40 });
  });
  it('parseEditions lê editora, ano, idioma, páginas, ISBN e capa', () => {
    const eds = parseEditions(editionsBody, 'OL1W');
    expect(eds).toHaveLength(3);
    expect(eds[0]).toMatchObject({ key: 'OL10M', publisher: 'Principis', publishYear: 2019, language: 'por', pages: 208, pagesSource: 'edition', format: 'Paperback', isbn13: '9786555522242' });
    expect(eds[0].coverUrl).toContain('/b/id/555-M.jpg');
    expect(eds[1].isbn13).toBe('9780306406157'); // convertido de ISBN-10
    expect(eds[2]).toMatchObject({ publisher: null, pages: null, language: null, isbn13: null });
  });
  it('parsers toleram entradas estranhas', () => {
    expect(parseSearch(null)).toEqual([]);
    expect(parseEditions('x', 'W')).toEqual([]);
    expect(parseBrasilApi([])).toBeNull();
  });
  it('parseBrasilApi lê editora, páginas e provedor', () => {
    expect(parseBrasilApi({ publisher: 'Rocco', page_count: 320, year: 2015, provider: 'cbl' })).toMatchObject({ publisher: 'Rocco', pages: 320, provider: 'cbl' });
    expect(parseBrasilApi({ title: 'x' })).toBeNull();
  });
});

describe('mergeConfirmation', () => {
  const base: Edition = {
    key: 'OL10M', workKey: 'OL1W', title: 'T', publisher: 'Rocco Ltda', publishYear: null, language: 'por', format: null,
    isbn13: '9786555522242', pages: 200, pagesSource: 'edition', coverUrl: null, confirmedBy: 'open-library',
  };
  it('a CBL prevalece em editora e páginas', () => {
    const r = mergeConfirmation(base, { publisher: 'Rocco', pages: 215, year: 2015, format: null, coverUrl: null, provider: 'cbl' });
    expect(r).toMatchObject({ publisher: 'Rocco', pages: 215, pagesSource: 'brasilapi', confirmedBy: 'cbl', publishYear: 2015 });
  });
  it('outros provedores só preenchem lacunas', () => {
    const r = mergeConfirmation(base, { publisher: 'Outra', pages: 999, year: null, format: null, coverUrl: null, provider: 'google-books' });
    expect(r).toMatchObject({ publisher: 'Rocco Ltda', pages: 200, pagesSource: 'edition', confirmedBy: 'google-books' });
    const empty = mergeConfirmation({ ...base, pages: null, pagesSource: null }, { publisher: null, pages: 180, year: null, format: null, coverUrl: null, provider: 'mercado-editorial' });
    expect(empty).toMatchObject({ pages: 180, pagesSource: 'brasilapi' });
  });
});

describe('chamadas com fetch simulado', () => {
  it('searchWorks monta a URL, prioriza português e usa cache na segunda vez', async () => {
    clearAllAppData();
    const fetchImpl = vi.fn(() => jsonResponse(searchBody)) as unknown as typeof fetch;
    const a = await searchWorks('Dom Casmurro', { fetchImpl });
    const b = await searchWorks('dom casmurro', { fetchImpl });
    expect(a).toEqual(b);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const url = String((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]);
    expect(url).toContain('openlibrary.org/search.json');
    expect(url).toContain('lang=por');
  });

  it('listEditions pagina enquanto houver mais edições que o tamanho da página', async () => {
    clearAllAppData();
    const calls: string[] = [];
    const fetchImpl = vi.fn((url: string) => {
      calls.push(url);
      return jsonResponse({ size: 150, entries: [{ key: `/books/OL${calls.length}M`, title: 'T' }] });
    }) as unknown as typeof fetch;
    const eds = await listEditions('OL1W', { fetchImpl });
    expect(eds).toHaveLength(2);
    expect(calls[0]).toContain('offset=0');
    expect(calls[1]).toContain('offset=100');
  });

  it('confirmEdition nunca lança: devolve a edição original quando a API falha', async () => {
    clearAllAppData();
    const original: Edition = {
      key: 'OL10M', workKey: 'OL1W', title: 'T', publisher: 'X', publishYear: null, language: 'por', format: null,
      isbn13: '9786555522242', pages: null, pagesSource: null, coverUrl: null, confirmedBy: 'open-library',
    };
    const fetchImpl = vi.fn(() => Promise.reject(new TypeError('network down'))) as unknown as typeof fetch;
    expect(await confirmEdition(original, { fetchImpl })).toEqual(original);
    const noIsbn = { ...original, isbn13: null };
    expect(await confirmEdition(noIsbn, { fetchImpl })).toEqual(noIsbn);
  });

  it('confirmEdition mescla a resposta e guarda em cache', async () => {
    clearAllAppData();
    const original: Edition = {
      key: 'OL10M', workKey: 'OL1W', title: 'T', publisher: null, publishYear: null, language: 'por', format: null,
      isbn13: '9786555522242', pages: null, pagesSource: null, coverUrl: null, confirmedBy: 'open-library',
    };
    const fetchImpl = vi.fn(() => jsonResponse({ publisher: 'Principis', page_count: 208, provider: 'cbl' })) as unknown as typeof fetch;
    const r1 = await confirmEdition(original, { fetchImpl });
    const r2 = await confirmEdition(original, { fetchImpl });
    expect(r1).toMatchObject({ publisher: 'Principis', pages: 208, confirmedBy: 'cbl' });
    expect(r2).toEqual(r1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('classifica erros: http, rede e tempo esgotado', async () => {
    clearAllAppData();
    const http = vi.fn(() => jsonResponse({}, 500)) as unknown as typeof fetch;
    await expect(searchWorks('erro http', { fetchImpl: http })).rejects.toMatchObject({ kind: 'http' });

    const net = vi.fn(() => Promise.reject(new TypeError('boom'))) as unknown as typeof fetch;
    await expect(searchWorks('erro rede', { fetchImpl: net })).rejects.toBeInstanceOf(ApiError);

    const slow = vi.fn((_url: string, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
      }),
    ) as unknown as typeof fetch;
    await expect(searchWorks('lento', { fetchImpl: slow, timeoutMs: 20 })).rejects.toMatchObject({ kind: 'timeout' });
  });
});

describe('runPool', () => {
  it('respeita o limite de concorrência', async () => {
    let running = 0;
    let peak = 0;
    await runPool([1, 2, 3, 4, 5, 6, 7], 3, async () => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running -= 1;
    });
    expect(peak).toBeLessThanOrEqual(3);
  });
});
