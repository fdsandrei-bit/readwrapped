export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const PUBLISHER_NOISE = new Set([
  'ltda', 'sa', 'editora', 'editoras', 'editores', 'editor', 'edicoes', 'edicao', 'editorial', 'livraria', 'livrarias',
  'livros', 'ed', 'publishing', 'publishers', 'publisher', 'press', 'books', 'book', 'group', 'grupo', 'inc', 'ltd', 'co',
]);

/** Chave de agrupamento de editoras: sem acento, sem pontuação e sem palavras genéricas. */
export function normalizePublisher(name: string): string {
  const base = stripAccents(name).toLowerCase().replace(/[.,;:()/\\'"“”‘’]/g, ' ').replace(/\s+/g, ' ').trim();
  const kept = base.split(' ').filter((w) => w && !PUBLISHER_NOISE.has(w));
  const key = kept.join(' ').trim();
  return key || base;
}

export function normalizeText(s: string): string {
  return stripAccents(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Converte ISBN-10 em ISBN-13; devolve null se inválido. */
export function isbn10to13(isbn10: string): string | null {
  const clean = isbn10.replace(/[^0-9Xx]/g, '');
  if (clean.length !== 10) return null;
  const core = '978' + clean.slice(0, 9);
  if (!/^\d{12}$/.test(core)) return null;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3);
  const check = (10 - (sum % 10)) % 10;
  return core + String(check);
}

export function cleanIsbn(raw: string): string {
  return raw.replace(/[^0-9Xx]/g, '').toUpperCase();
}
