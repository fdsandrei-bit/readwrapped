// Cache simples em localStorage (com fallback em memória). Ele fica no navegador de cada pessoa:
// não existe cache compartilhado entre usuários, porque o app não tem servidor.
const PREFIX = 'mael:v1:';
const memory = new Map<string, string>();

function backend(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* acesso negado (modo privado etc.) */
  }
  return null;
}

export function readRaw(key: string): string | null {
  const store = backend();
  try {
    return store ? store.getItem(PREFIX + key) : (memory.get(PREFIX + key) ?? null);
  } catch {
    return memory.get(PREFIX + key) ?? null;
  }
}

export function writeRaw(key: string, value: string): void {
  const store = backend();
  try {
    if (store) store.setItem(PREFIX + key, value);
    else memory.set(PREFIX + key, value);
  } catch {
    memory.set(PREFIX + key, value); // cota cheia: guarda só na sessão
  }
}

export function removeRaw(key: string): void {
  memory.delete(PREFIX + key);
  try {
    backend()?.removeItem(PREFIX + key);
  } catch {
    /* ignora */
  }
}

interface Envelope<T> {
  at: number;
  value: T;
}

export function cacheGet<T>(key: string, maxAgeMs: number, now = Date.now()): T | null {
  const raw = readRaw(key);
  if (!raw) return null;
  try {
    const env = JSON.parse(raw) as Envelope<T>;
    if (typeof env.at !== 'number' || now - env.at > maxAgeMs) return null;
    return env.value;
  } catch {
    return null;
  }
}

export function cacheSet<T>(key: string, value: T, now = Date.now()): void {
  writeRaw(key, JSON.stringify({ at: now, value } satisfies Envelope<T>));
}

export function clearAllAppData(): void {
  memory.clear();
  const store = backend();
  if (!store) return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIX)) toRemove.push(k);
    }
    toRemove.forEach((k) => store.removeItem(k));
  } catch {
    /* ignora */
  }
}

export const DAY_MS = 86_400_000;
