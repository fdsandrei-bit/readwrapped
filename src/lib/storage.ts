import type { BookEntry, Profile } from '../types';
import { readRaw, writeRaw } from './cache';

export function loadProfile(): Profile | null {
  const raw = readRaw('profile');
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Profile;
    return p && typeof p.name === 'string' && typeof p.countryCode === 'string' ? p : null;
  } catch {
    return null;
  }
}

export function saveProfile(profile: Profile): void {
  writeRaw('profile', JSON.stringify(profile));
}

export function loadBooks(): BookEntry[] {
  const raw = readRaw('books');
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as BookEntry[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveBooks(books: BookEntry[]): void {
  writeRaw('books', JSON.stringify(books));
}

/** Livro favorito por ano: { "2026": "<id do livro>" } */
export function loadFavorites(): Record<string, string> {
  const raw = readRaw('favorites');
  if (!raw) return {};
  try {
    const map = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(map).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  } catch {
    return {};
  }
}

export function saveFavorites(map: Record<string, string>): void {
  writeRaw('favorites', JSON.stringify(map));
}

export function saveFavorite(year: number, bookId: string | null): void {
  const map = loadFavorites();
  if (bookId) map[String(year)] = bookId;
  else delete map[String(year)];
  writeRaw('favorites', JSON.stringify(map));
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
