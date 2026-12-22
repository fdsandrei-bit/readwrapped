import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { bookToRow, hydrate, mergeBooks, profileToRow, pushBooks, pushFavorite, rowToBook, rowToProfile, type RemoteData } from '../lib/remote';
import type { BookEntry, Profile } from '../types';

function book(id: string, title = `Livro ${id}`, finishDate = '2026-03-01'): BookEntry {
  return { id, workKey: null, editionKey: null, isbn13: null, title, author: 'A', publisher: 'P', publishYear: 2020, language: 'por', coverUrl: null, pages: 200, pagesSource: 'manual', category: 'Romance', startDate: null, finishDate, source: 'manual' };
}
const profile: Profile = { name: 'Ana', age: 30, countryCode: 'BR', createdAt: '2026-01-01T00:00:00.000Z' };
const empty: RemoteData = { profile: null, books: [], favorites: {} };

describe('mapeamento linha <-> objeto', () => {
  it('perfil faz ida e volta', () => {
    const row = profileToRow('u1', profile);
    expect(row.country_code).toBe('BR');
    expect(rowToProfile({ ...row, user_id: 'u1' })).toEqual(profile);
  });
  it('livro faz ida e volta e a coluna manda no id e na data', () => {
    const b = book('x1');
    const row = bookToRow('u1', b);
    expect(row).toMatchObject({ user_id: 'u1', id: 'x1', finish_date: '2026-03-01' });
    expect(rowToBook(row)).toEqual(b);
    expect(rowToBook({ ...row, finish_date: '2026-04-02' }).finishDate).toBe('2026-04-02');
  });
});

describe('mergeBooks / hydrate', () => {
  it('soma só o que não existe na nuvem (mesmo título e data = mesmo livro)', () => {
    const remote = [book('r1', 'Dom Casmurro', '2026-02-01')];
    const local = [book('l1', ' dom casmurro ', '2026-02-01'), book('l2', 'Outro', '2026-02-02')];
    expect(mergeBooks(remote, local).map((b) => b.id)).toEqual(['r1', 'l2']);
  });
  it('conta nova com dados locais: sobe tudo', () => {
    const h = hydrate(empty, { profile, books: [book('a')], favorites: { '2026': 'a' } });
    expect(h.needsUpload).toBe(true);
    expect(h.profile).toEqual(profile);
    expect(h.books).toHaveLength(1);
    expect(h.favorites).toEqual({ '2026': 'a' });
  });
  it('conta nova sem nada local: não envia nada', () => {
    const h = hydrate(empty, empty);
    expect(h.needsUpload).toBe(false);
    expect(h.profile).toBeNull();
  });
  it('nuvem completa e local vazio: não envia nada e a nuvem manda', () => {
    const remote: RemoteData = { profile, books: [book('r1')], favorites: { '2026': 'r1' } };
    const h = hydrate(remote, empty);
    expect(h.needsUpload).toBe(false);
    expect(h.books.map((b) => b.id)).toEqual(['r1']);
  });
  it('favorito local que aponta para livro inexistente é descartado; o da nuvem vence', () => {
    const remote: RemoteData = { profile, books: [book('r1')], favorites: { '2026': 'r1' } };
    const local: RemoteData = { profile: null, books: [], favorites: { '2026': 'zzz', '2025': 'ghost' } };
    expect(hydrate(remote, local).favorites).toEqual({ '2026': 'r1' });
  });
  it('perfil da nuvem vence o local', () => {
    const remote: RemoteData = { profile: { ...profile, name: 'Da nuvem' }, books: [], favorites: {} };
    expect(hydrate(remote, { ...empty, profile }).profile?.name).toBe('Da nuvem');
  });
});

/** Cliente falso que só registra as chamadas encadeadas. */
function fakeDb() {
  const calls: unknown[][] = [];
  const chain = (table: string): Record<string, unknown> => {
    const node: Record<string, unknown> = {};
    for (const m of ['upsert', 'delete', 'eq', 'not']) {
      node[m] = (...args: unknown[]) => {
        calls.push([table, m, ...args]);
        return node;
      };
    }
    node.then = (resolve: (v: { error: null }) => void) => resolve({ error: null });
    return node;
  };
  return { db: { from: chain } as unknown as SupabaseClient, calls };
}

describe('pushBooks / pushFavorite', () => {
  it('grava os livros e apaga os que não estão mais na lista', async () => {
    const { db, calls } = fakeDb();
    await pushBooks(db, 'u1', [book('a'), book('b')]);
    expect(calls[0].slice(0, 2)).toEqual(['books', 'upsert']);
    expect(calls.find((c) => c[1] === 'not')).toEqual(['books', 'not', 'id', 'in', '("a","b")']);
  });
  it('lista vazia apaga todos os livros do usuário (sem upsert)', async () => {
    const { db, calls } = fakeDb();
    await pushBooks(db, 'u1', []);
    expect(calls.some((c) => c[1] === 'upsert')).toBe(false);
    expect(calls.some((c) => c[1] === 'not')).toBe(false);
    expect(calls.find((c) => c[1] === 'delete')).toBeTruthy();
  });
  it('id com aspas não quebra o filtro', async () => {
    const { db, calls } = fakeDb();
    await pushBooks(db, 'u1', [book('a"b')]);
    expect(calls.find((c) => c[1] === 'not')?.[4]).toBe('("ab")');
  });
  it('favorito: upsert quando há livro, delete quando limpa', async () => {
    const f1 = fakeDb();
    await pushFavorite(f1.db, 'u1', 2026, 'a');
    expect(f1.calls[0]).toEqual(['favorites', 'upsert', { user_id: 'u1', year: 2026, book_id: 'a' }, { onConflict: 'user_id,year' }]);
    const f2 = fakeDb();
    await pushFavorite(f2.db, 'u1', 2026, null);
    expect(f2.calls.map((c) => c[1])).toEqual(['delete', 'eq', 'eq']);
  });
});
