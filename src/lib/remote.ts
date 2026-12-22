import type { SupabaseClient } from '@supabase/supabase-js';
import type { BookEntry, Profile } from '../types';

export interface RemoteData {
  profile: Profile | null;
  books: BookEntry[];
  favorites: Record<string, string>;
}

interface ProfileRow {
  user_id: string;
  name: string;
  age: number;
  country_code: string;
  created_at: string;
}
interface BookRow {
  user_id: string;
  id: string;
  finish_date: string;
  data: BookEntry;
}

export const profileToRow = (userId: string, p: Profile) => ({
  user_id: userId,
  name: p.name,
  age: p.age,
  country_code: p.countryCode,
  created_at: p.createdAt,
  updated_at: new Date().toISOString(),
});

export const rowToProfile = (r: ProfileRow): Profile => ({ name: r.name, age: r.age, countryCode: r.country_code, createdAt: r.created_at });

export const bookToRow = (userId: string, b: BookEntry) => ({ user_id: userId, id: b.id, finish_date: b.finishDate, data: b });

/** O id e a data vêm das colunas (fonte de verdade); o resto vem do JSON. */
export const rowToBook = (r: BookRow): BookEntry => ({ ...r.data, id: r.id, finishDate: r.finish_date });

function check(error: { message: string } | null, what: string): void {
  if (error) throw new Error(`${what}: ${error.message}`);
}

export async function fetchRemote(db: SupabaseClient): Promise<RemoteData> {
  const [p, b, f] = await Promise.all([
    db.from('profiles').select('*').maybeSingle(),
    db.from('books').select('*').order('finish_date', { ascending: true }),
    db.from('favorites').select('year, book_id'),
  ]);
  check(p.error, 'perfil');
  check(b.error, 'livros');
  check(f.error, 'favoritos');
  const favorites: Record<string, string> = {};
  for (const row of (f.data ?? []) as { year: number; book_id: string }[]) favorites[String(row.year)] = row.book_id;
  return {
    profile: p.data ? rowToProfile(p.data as ProfileRow) : null,
    books: ((b.data ?? []) as BookRow[]).map(rowToBook),
    favorites,
  };
}

export async function pushProfile(db: SupabaseClient, userId: string, p: Profile): Promise<void> {
  const { error } = await db.from('profiles').upsert(profileToRow(userId, p), { onConflict: 'user_id' });
  check(error, 'perfil');
}

/** Envia o estado completo: grava os livros atuais e remove do banco os que sumiram. */
export async function pushBooks(db: SupabaseClient, userId: string, books: BookEntry[]): Promise<void> {
  if (books.length > 0) {
    const { error } = await db.from('books').upsert(books.map((b) => bookToRow(userId, b)), { onConflict: 'user_id,id' });
    check(error, 'livros');
  }
  const ids = books.map((b) => b.id.replace(/["\\]/g, ''));
  const del = db.from('books').delete().eq('user_id', userId);
  const { error } = await (ids.length > 0 ? del.not('id', 'in', `(${ids.map((i) => `"${i}"`).join(',')})`) : del);
  check(error, 'livros');
}

export async function pushFavorite(db: SupabaseClient, userId: string, year: number, bookId: string | null): Promise<void> {
  if (bookId) {
    const { error } = await db.from('favorites').upsert({ user_id: userId, year, book_id: bookId }, { onConflict: 'user_id,year' });
    check(error, 'favorito');
  } else {
    const { error } = await db.from('favorites').delete().eq('user_id', userId).eq('year', year);
    check(error, 'favorito');
  }
}

/** Apaga perfil, livros e favoritos da conta (a conta de e-mail continua existindo). */
export async function deleteRemoteData(db: SupabaseClient, userId: string): Promise<void> {
  for (const table of ['favorites', 'books', 'profiles'] as const) {
    const { error } = await db.from(table).delete().eq('user_id', userId);
    check(error, table);
  }
}

/** Exclui o usuário e tudo que é dele (função SQL `delete_my_account`). */
export async function deleteAccount(db: SupabaseClient): Promise<void> {
  const { error } = await db.rpc('delete_my_account');
  check(error, 'conta');
}

// ---------- Regras de junção (puras, testadas) ----------

const bookKey = (b: BookEntry) => `${b.title.trim().toLowerCase()}|${b.finishDate}`;

/** Livros da nuvem + livros locais que ainda não existem lá (mesmo título e data de término = mesmo livro). */
export function mergeBooks(remote: BookEntry[], local: BookEntry[]): BookEntry[] {
  const seen = new Set(remote.map(bookKey));
  const ids = new Set(remote.map((b) => b.id));
  const extra = local.filter((b) => !seen.has(bookKey(b)) && !ids.has(b.id));
  return [...remote, ...extra];
}

export interface Hydration {
  profile: Profile | null;
  books: BookEntry[];
  favorites: Record<string, string>;
  /** há algo local que a nuvem ainda não tem e precisa ser enviado */
  needsUpload: boolean;
}

/** Decide o estado inicial depois do login: a nuvem manda; o que só existe no aparelho é somado e enviado. */
export function hydrate(remote: RemoteData, local: RemoteData): Hydration {
  const profile = remote.profile ?? local.profile;
  const books = mergeBooks(remote.books, local.books);
  const finalIds = new Set(books.map((b) => b.id));
  const favorites = { ...Object.fromEntries(Object.entries(local.favorites).filter(([, id]) => finalIds.has(id))), ...remote.favorites };
  const needsUpload =
    (!remote.profile && !!local.profile) ||
    books.length !== remote.books.length ||
    Object.keys(favorites).some((y) => remote.favorites[y] !== favorites[y]);
  return { profile, books, favorites, needsUpload };
}
