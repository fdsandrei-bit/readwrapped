import type { Edition } from '../types';
import { normalizePublisher } from './normalize';

export interface EditionGroup {
  id: string;
  publisher: string; // nome de exibição (o mais frequente no grupo)
  editions: Edition[];
  hasPortuguese: boolean;
  hasPages: boolean;
  hasCbl: boolean;
  latestYear: number;
}

const UNKNOWN_PUBLISHER = 'Editora não informada';

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = values[0];
  let bestN = 0;
  for (const [v, n] of counts) {
    if (n > bestN) {
      best = v;
      bestN = n;
    }
  }
  return best;
}

/** Edições em português; se a obra não tem nenhuma, mostra todas. `showAll` força todas. */
export function filterByLanguage(editions: Edition[], showAll: boolean): Edition[] {
  if (showAll) return editions;
  const hasPt = editions.some((e) => e.language === 'por');
  if (!hasPt) return editions;
  return editions.filter((e) => e.language === 'por' || e.language === null);
}

export function groupEditions(editions: Edition[]): EditionGroup[] {
  const byKey = new Map<string, Edition[]>();
  for (const e of editions) {
    if (!e.title.trim()) continue;
    const key = e.publisher ? normalizePublisher(e.publisher) : '__unknown__';
    const list = byKey.get(key);
    if (list) list.push(e);
    else byKey.set(key, [e]);
  }

  const groups: EditionGroup[] = [];
  for (const [id, list] of byKey) {
    list.sort((a, b) => (b.publishYear ?? 0) - (a.publishYear ?? 0));
    const raws = list.map((e) => e.publisher?.trim()).filter((p): p is string => !!p);
    groups.push({
      id,
      publisher: id === '__unknown__' ? UNKNOWN_PUBLISHER : mostCommon(raws),
      editions: list,
      hasPortuguese: list.some((e) => e.language === 'por'),
      hasPages: list.some((e) => e.pages !== null),
      hasCbl: list.some((e) => e.confirmedBy === 'cbl'),
      latestYear: Math.max(0, ...list.map((e) => e.publishYear ?? 0)),
    });
  }

  const flag = (b: boolean) => (b ? 1 : 0);
  groups.sort((a, b) => {
    if (a.id === '__unknown__') return 1;
    if (b.id === '__unknown__') return -1;
    return (
      flag(b.hasPortuguese) - flag(a.hasPortuguese) ||
      flag(b.hasPages) - flag(a.hasPages) ||
      flag(b.hasCbl) - flag(a.hasCbl) ||
      b.latestYear - a.latestYear ||
      a.publisher.localeCompare(b.publisher, 'pt-BR')
    );
  });
  return groups;
}
