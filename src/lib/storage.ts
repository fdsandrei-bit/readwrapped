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

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
