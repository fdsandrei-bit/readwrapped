import type { BookEntry, CountryBenchmark, Profile } from '../types';
import type { CoverItem, ShareModel } from './share';
import { ageNote, compareToBenchmark, fmtDec, fmtInt, type Badge, type Stats } from './stats';

export type SlideId = 'total' | 'pace' | 'highlights' | 'projection' | 'brazil' | 'country' | 'age' | 'badge' | 'favoriteBook';

export interface SlideDef {
  id: SlideId;
  theme: string;
  /** Conteúdo do cartão: a tela e a imagem compartilhada são desenhadas a partir dele. */
  model: ShareModel;
  shareable: boolean;
  shareHint?: string;
}

export const DISCLAIMER = 'Dados de pesquisas nacionais com anos e metodologias diferentes — use como referência aproximada, não como ranking oficial.';

export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function comparisonParts(stats: Stats, bench: CountryBenchmark, nowYear: number): Pick<ShareModel, 'big' | 'text' | 'sub'> {
  const c = compareToBenchmark(stats.totalBooks, stats.daysElapsed, stats.daysInYear, bench.avgBooksPerYear);
  const when = stats.year < nowYear ? 'no ano' : 'neste ponto do ano';
  if (c.diffPercent === null || c.direction === null) {
    return { text: 'Ainda não dá para fazer essa comparação.' };
  }
  const pct = Math.abs(Math.round(c.diffPercent));
  return {
    big: c.direction === 'equal' ? '≈ igual' : `${c.direction === 'above' ? '+' : '−'}${fmtInt(pct)}%`,
    text:
      c.direction === 'equal'
        ? `Você está no mesmo ritmo de um leitor ${bench.of} ${when}.`
        : `Você já leu ${fmtInt(pct)}% ${c.direction === 'above' ? 'a mais' : 'a menos'} que a média de um leitor ${bench.of} ${when}.`,
    sub: `Você: ${fmtInt(stats.totalBooks)} ${plural(stats.totalBooks, 'livro', 'livros')} · Esperado até aqui: ≈ ${fmtDec(c.expectedSoFar)}`,
  };
}

/** Capas de todos os livros do ano, na ordem em que foram terminados. */
export function coverItems(books: BookEntry[]): CoverItem[] {
  return [...books].sort((a, b) => a.finishDate.localeCompare(b.finishDate)).map((b) => ({ url: b.coverUrl, title: b.title }));
}

export interface SlideInput {
  profile: Profile;
  yearBooks: BookEntry[];
  stats: Stats;
  nowYear: number;
  brazil: CountryBenchmark;
  compare: CountryBenchmark;
  badge: Badge;
  favorite: BookEntry | null;
}

export function buildSlides(i: SlideInput): SlideDef[] {
  const { profile, yearBooks, stats, nowYear, brazil, compare, badge, favorite } = i;
  const year = stats.year;
  const slides: SlideDef[] = [];

  slides.push({
    id: 'total',
    theme: 'purple',
    shareable: true,
    model: {
      eyebrow: `${profile.name}, em ${year} você leu`,
      big: fmtInt(stats.totalBooks),
      text: plural(stats.totalBooks, 'livro', 'livros'),
      sub: `${fmtInt(stats.totalPages)} ${plural(stats.totalPages, 'página', 'páginas')} no total`,
      covers: coverItems(yearBooks),
    },
  });

  slides.push({
    id: 'pace',
    theme: 'pink',
    shareable: true,
    model: {
      eyebrow: 'Seu ritmo',
      big: fmtDec(stats.pagesPerDay),
      text: 'páginas por dia, em média',
      sub: `Considerando ${fmtInt(stats.daysElapsed)} dias de ${year}`,
    },
  });

  const row = (label: string, top: { name: string; count: number } | null) => ({
    label,
    value: top?.name ?? '—',
    note: top && top.count > 1 ? `${top.count} livros` : undefined,
  });
  slides.push({
    id: 'highlights',
    theme: 'green',
    shareable: true,
    model: {
      eyebrow: 'Seus favoritos',
      rows: [row('Categoria', stats.topCategory), row('Autor', stats.topAuthor), row('Editora', stats.topPublisher)],
      sub: stats.totalBooks === 1 ? 'Com mais livros, esses destaques ficam mais interessantes.' : undefined,
    },
  });

  const p = stats.projection;
  const projection: ShareModel = { eyebrow: 'Até 31/12' };
  if (p.level === 'closed') {
    projection.big = fmtInt(stats.totalBooks);
    projection.text = `${plural(stats.totalBooks, 'livro', 'livros')} em ${year}. Esse ano já fechou.`;
  } else if (p.level === 'too_early' || p.books === null || p.pages === null) {
    projection.big = '—';
    projection.text = 'Ainda é cedo para projetar.';
    projection.sub = 'A projeção aparece depois de 30 dias do ano e melhora conforme você registra mais livros.';
  } else {
    projection.big = `≈ ${fmtInt(p.books)}`;
    projection.text = `${plural(p.books, 'livro', 'livros')} e cerca de ${fmtInt(p.pages)} páginas até o fim de ${year}, no ritmo atual.`;
    if (p.level === 'low_data') projection.sub = 'Com apenas 1 livro registrado a projeção é pouco precisa. Adicione mais livros para melhorá-la.';
  }
  slides.push({ id: 'projection', theme: 'blue', shareable: true, model: projection });

  slides.push({
    id: 'brazil',
    theme: 'yellow',
    shareable: true,
    model: { eyebrow: `Comparado ${brazil.to}`, ...comparisonParts(stats, brazil, nowYear), fine: `${brazil.source}. ${DISCLAIMER}` },
  });

  slides.push({
    id: 'country',
    theme: 'teal',
    shareable: true,
    model: { eyebrow: `Comparado ${compare.to}`, ...comparisonParts(stats, compare, nowYear), fine: `${compare.source}. ${DISCLAIMER}` },
  });

  slides.push({
    id: 'age',
    theme: 'violet',
    shareable: true,
    model: {
      eyebrow: `Para a sua idade (${profile.age} anos)`,
      text: ageNote(profile.age),
      textSize: 'lg',
      fine: 'Comparação qualitativa com base na pesquisa Retratos da Leitura no Brasil (2024). Não existe dado público preciso por idade exata.',
    },
  });

  slides.push({
    id: 'badge',
    theme: 'gold',
    shareable: true,
    model: {
      eyebrow: 'Seu selo de leitor',
      big: badge.label,
      bigSize: 'lg',
      text: badge.description,
      sub:
        stats.estimatedPagesBooks > 0
          ? `${stats.estimatedPagesBooks} ${plural(stats.estimatedPagesBooks, 'livro com páginas estimadas ou informadas', 'livros com páginas estimadas ou informadas')} por você.`
          : undefined,
    },
  });

  slides.push(
    favorite
      ? {
          id: 'favoriteBook',
          theme: 'rose',
          shareable: true,
          model: {
            eyebrow: `Seu livro favorito de ${year}`,
            hero: { url: favorite.coverUrl, title: favorite.title, subtitle: `${favorite.author}${favorite.publisher ? ` · ${favorite.publisher}` : ''}` },
          },
        }
      : {
          id: 'favoriteBook',
          theme: 'rose',
          shareable: false,
          shareHint: 'Escolha um livro para poder compartilhar.',
          model: { eyebrow: 'Seu livro favorito', text: `Qual foi o seu favorito de ${year}? Toque em uma capa.` },
        },
  );

  return slides;
}
