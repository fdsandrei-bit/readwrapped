import { stripAccents } from './normalize';

export const CATEGORIES = [
  'Quadrinhos e Mangá',
  'Infantojuvenil',
  'Poesia',
  'Terror',
  'Policial e Suspense',
  'Fantasia',
  'Ficção Científica',
  'Romance',
  'Biografia e Memórias',
  'História',
  'Filosofia',
  'Religião e Espiritualidade',
  'Negócios e Economia',
  'Autoajuda e Desenvolvimento',
  'Ciência',
  'Tecnologia',
  'Ficção e Literatura',
  'Outros',
] as const;

export type Category = (typeof CATEGORIES)[number];

// Ordem importa: vale a PRIMEIRA regra que casar. Palavras-chave sem acento, em minúsculas.
const RULES: { category: Category; keywords: string[] }[] = [
  { category: 'Quadrinhos e Mangá', keywords: ['comic', 'graphic novel', 'manga', 'quadrinho', 'hq'] },
  { category: 'Infantojuvenil', keywords: ['juvenile', 'children', 'young adult', 'infantil', 'juvenil', 'infantojuvenil'] },
  { category: 'Poesia', keywords: ['poetry', 'poem', 'poesia'] },
  { category: 'Terror', keywords: ['horror', 'terror'] },
  { category: 'Policial e Suspense', keywords: ['mystery', 'thriller', 'detective', 'crime', 'suspense', 'policial'] },
  { category: 'Fantasia', keywords: ['fantasy', 'fantasia'] },
  { category: 'Ficção Científica', keywords: ['science fiction', 'sci-fi', 'ficcao cientifica'] },
  { category: 'Romance', keywords: ['romance', 'love stories'] },
  { category: 'Biografia e Memórias', keywords: ['biography', 'memoir', 'autobiography', 'biografia'] },
  { category: 'História', keywords: ['history', 'historia'] },
  { category: 'Filosofia', keywords: ['philosophy', 'filosofia'] },
  { category: 'Religião e Espiritualidade', keywords: ['religion', 'spirituality', 'bible', 'religiao', 'espiritualidade'] },
  { category: 'Negócios e Economia', keywords: ['business', 'economics', 'management', 'finance', 'negocios', 'economia'] },
  { category: 'Autoajuda e Desenvolvimento', keywords: ['self-help', 'self help', 'personal development', 'habits', 'autoajuda'] },
  { category: 'Ciência', keywords: ['science', 'physics', 'biology', 'mathematics', 'ciencia'] },
  { category: 'Tecnologia', keywords: ['computers', 'programming', 'technology', 'tecnologia'] },
  { category: 'Ficção e Literatura', keywords: ['fiction', 'literature', 'novel', 'ficcao', 'literatura'] },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Palavra inteira (com plural simples), para "history" não casar com "historical".
const COMPILED = RULES.map((r) => ({
  category: r.category,
  patterns: r.keywords.map((k) => new RegExp(`(?:^|[^a-z0-9])${escapeRe(k)}s?(?:$|[^a-z0-9])`)),
}));

export function deriveCategory(subjects: string[]): Category {
  const normalized = subjects.map((s) => stripAccents(s).toLowerCase());
  for (const rule of COMPILED) {
    if (normalized.some((s) => rule.patterns.some((p) => p.test(s)))) return rule.category;
  }
  return 'Outros';
}
