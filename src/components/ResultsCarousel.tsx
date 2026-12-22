import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BENCHMARKS, countryName, getBenchmark } from '../data/benchmarks';
import { ageNote, compareToBenchmark, computeStats, fmtDec, fmtInt, pickBadge, yearsWithBooks, type Stats } from '../lib/stats';
import type { BookEntry, CountryBenchmark, Profile } from '../types';

interface Props {
  profile: Profile;
  books: BookEntry[];
  onBack: () => void;
}

interface Slide {
  id: string;
  theme: string;
  node: ReactNode;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const DISCLAIMER = 'Dados de pesquisas nacionais com anos e metodologias diferentes — use como referência aproximada, não como ranking oficial.';

function Comparison({ stats, bench, nowYear }: { stats: Stats; bench: CountryBenchmark; nowYear: number }) {
  const c = compareToBenchmark(stats.totalBooks, stats.daysElapsed, stats.daysInYear, bench.avgBooksPerYear);
  const when = stats.year < nowYear ? 'no ano' : 'neste ponto do ano';
  if (c.diffPercent === null || c.direction === null) {
    return <p className="slide-text">Ainda não dá para comparar com {bench.countryName}.</p>;
  }
  const pct = Math.abs(Math.round(c.diffPercent));
  return (
    <>
      <p className="big-number" data-testid="compare-pct">
        {c.direction === 'equal' ? '≈ igual' : `${c.direction === 'above' ? '+' : '−'}${fmtInt(pct)}%`}
      </p>
      <p className="slide-text">
        {c.direction === 'equal'
          ? `Você está no mesmo ritmo de um leitor de ${bench.countryName} ${when}.`
          : `Você já leu ${fmtInt(pct)}% ${c.direction === 'above' ? 'a mais' : 'a menos'} que a média de um leitor de ${bench.countryName} ${when}.`}
      </p>
      <p className="slide-sub">
        Você: {fmtInt(stats.totalBooks)} {plural(stats.totalBooks, 'livro', 'livros')} · Esperado até aqui: ≈ {fmtDec(c.expectedSoFar)}
      </p>
    </>
  );
}

export function ResultsCarousel({ profile, books, onBack }: Props) {
  const today = useMemo(() => new Date(), []);
  const nowYear = today.getFullYear();
  const years = useMemo(() => yearsWithBooks(books), [books]);
  const [year, setYear] = useState<number>(years.includes(nowYear) ? nowYear : years[0]);
  const stats = useMemo(() => computeStats(books, year, today), [books, year, today]);

  const brazil = getBenchmark('BR') as CountryBenchmark;
  const userBench = getBenchmark(profile.countryCode);
  const [compareCode, setCompareCode] = useState(userBench && userBench.countryCode !== 'BR' ? userBench.countryCode : 'US');
  const compareBench = getBenchmark(compareCode) ?? BENCHMARKS[1];
  const badge = useMemo(() => pickBadge(stats, brazil.avgBooksPerYear), [stats, brazil.avgBooksPerYear]);

  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);

  const slides: Slide[] = [];

  slides.push({
    id: 'total',
    theme: 'purple',
    node: (
      <>
        <p className="slide-eyebrow">{profile.name}, em {stats.year} você leu</p>
        <p className="big-number" data-testid="total-books">{fmtInt(stats.totalBooks)}</p>
        <p className="slide-text">{plural(stats.totalBooks, 'livro', 'livros')}</p>
        <p className="slide-sub">
          {fmtInt(stats.totalPages)} {plural(stats.totalPages, 'página', 'páginas')} no total
        </p>
      </>
    ),
  });

  slides.push({
    id: 'pace',
    theme: 'pink',
    node: (
      <>
        <p className="slide-eyebrow">Seu ritmo</p>
        <p className="big-number" data-testid="pages-per-day">{fmtDec(stats.pagesPerDay)}</p>
        <p className="slide-text">páginas por dia, em média</p>
        <p className="slide-sub">
          Considerando {fmtInt(stats.daysElapsed)} dias de {stats.year}
        </p>
      </>
    ),
  });

  slides.push({
    id: 'favorites',
    theme: 'green',
    node: (
      <>
        <p className="slide-eyebrow">Seus favoritos</p>
        <dl className="favorites">
          <div>
            <dt>Categoria</dt>
            <dd>
              {stats.topCategory?.name ?? '—'}
              {stats.topCategory && stats.topCategory.count > 1 ? <small> · {stats.topCategory.count} livros</small> : null}
            </dd>
          </div>
          <div>
            <dt>Autor</dt>
            <dd>
              {stats.topAuthor?.name ?? '—'}
              {stats.topAuthor && stats.topAuthor.count > 1 ? <small> · {stats.topAuthor.count} livros</small> : null}
            </dd>
          </div>
          <div>
            <dt>Editora</dt>
            <dd>
              {stats.topPublisher?.name ?? '—'}
              {stats.topPublisher && stats.topPublisher.count > 1 ? <small> · {stats.topPublisher.count} livros</small> : null}
            </dd>
          </div>
        </dl>
        {stats.totalBooks === 1 && <p className="slide-sub">Com mais livros, esses destaques ficam mais interessantes.</p>}
      </>
    ),
  });

  const p = stats.projection;
  slides.push({
    id: 'projection',
    theme: 'blue',
    node: (
      <>
        <p className="slide-eyebrow">Até 31/12</p>
        {p.level === 'closed' && (
          <>
            <p className="big-number">{fmtInt(stats.totalBooks)}</p>
            <p className="slide-text">{plural(stats.totalBooks, 'livro', 'livros')} em {stats.year}. Esse ano já fechou.</p>
          </>
        )}
        {p.level === 'too_early' && (
          <>
            <p className="big-number">—</p>
            <p className="slide-text">Ainda é cedo para projetar.</p>
            <p className="slide-sub">A projeção aparece depois de 30 dias do ano e melhora conforme você registra mais livros.</p>
          </>
        )}
        {(p.level === 'ok' || p.level === 'low_data') && p.books !== null && p.pages !== null && (
          <>
            <p className="big-number" data-testid="projection-books">≈ {fmtInt(p.books)}</p>
            <p className="slide-text">
              {plural(p.books, 'livro', 'livros')} e cerca de {fmtInt(p.pages)} páginas até o fim de {stats.year}, no ritmo atual.
            </p>
            {p.level === 'low_data' && <p className="slide-sub">Com apenas 1 livro registrado a projeção é pouco precisa. Adicione mais livros para melhorá-la.</p>}
          </>
        )}
      </>
    ),
  });

  slides.push({
    id: 'brazil',
    theme: 'yellow',
    node: (
      <>
        <p className="slide-eyebrow">Comparado ao Brasil</p>
        <Comparison stats={stats} bench={brazil} nowYear={nowYear} />
        <p className="fine">{brazil.source}. {DISCLAIMER}</p>
      </>
    ),
  });

  slides.push({
    id: 'country',
    theme: 'teal',
    node: (
      <>
        <p className="slide-eyebrow">Comparado a outro país</p>
        <label className="inline-select">
          <span className="sr-only">Escolha um país para comparar</span>
          <select value={compareCode} onChange={(e) => setCompareCode(e.target.value)} aria-label="País para comparar">
            {BENCHMARKS.filter((b) => b.countryCode !== 'BR').map((b) => (
              <option key={b.countryCode} value={b.countryCode}>
                {b.countryName}
              </option>
            ))}
          </select>
        </label>
        {!userBench && <p className="slide-sub">Ainda não temos dados comparáveis de {countryName(profile.countryCode)}. Escolha outro país.</p>}
        <Comparison stats={stats} bench={compareBench} nowYear={nowYear} />
        <p className="fine">{compareBench.source}. {DISCLAIMER}</p>
      </>
    ),
  });

  slides.push({
    id: 'age',
    theme: 'violet',
    node: (
      <>
        <p className="slide-eyebrow">Para a sua idade ({profile.age} anos)</p>
        <p className="slide-text large">{ageNote(profile.age)}</p>
        <p className="fine">Comparação qualitativa com base na pesquisa Retratos da Leitura no Brasil (2024). Não existe dado público preciso por idade exata.</p>
      </>
    ),
  });

  slides.push({
    id: 'badge',
    theme: 'gold',
    node: (
      <>
        <p className="slide-eyebrow">Seu selo de leitor</p>
        <p className="big-text" data-testid="badge-label">{badge.label}</p>
        <p className="slide-text">{badge.description}</p>
        {stats.estimatedPagesBooks > 0 && (
          <p className="slide-sub">
            {stats.estimatedPagesBooks} {plural(stats.estimatedPagesBooks, 'livro com páginas estimadas ou informadas', 'livros com páginas estimadas ou informadas')} por você.
          </p>
        )}
        <button type="button" className="btn light" onClick={onBack}>
          Voltar aos meus livros
        </button>
      </>
    ),
  });

  const last = slides.length - 1;
  const go = (i: number) => setIndex(Math.max(0, Math.min(last, i)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'SELECT' || tag === 'INPUT') return;
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(last, i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);

  const slide = slides[index];

  return (
    <section className="screen results" aria-label="Seus resultados">
      <header className="topbar">
        <button type="button" className="btn ghost small" onClick={onBack}>
          ← Meus livros
        </button>
        {years.length > 1 && (
          <label className="inline-select year">
            <span className="sr-only">Ano</span>
            <select
              value={year}
              onChange={(e) => {
                setYear(Number(e.target.value));
                setIndex(0);
              }}
              aria-label="Ano dos resultados"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="counter" aria-live="polite">
          {index + 1} / {slides.length}
        </span>
      </header>

      <div
        className={`slide theme-${slide.theme}`}
        key={`${slide.id}-${year}`}
        data-testid={`slide-${slide.id}`}
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
        }}
      >
        {slide.node}
      </div>

      <nav className="carousel-nav" aria-label="Navegar pelos resultados">
        <button type="button" className="btn secondary" onClick={() => go(index - 1)} disabled={index === 0}>
          Anterior
        </button>
        <div className="dots" role="tablist">
          {slides.map((s, i) => (
            <button key={s.id} type="button" role="tab" aria-selected={i === index} aria-label={`Cartão ${i + 1}`} className={`dot-btn${i === index ? ' active' : ''}`} onClick={() => go(i)} />
          ))}
        </div>
        <button type="button" className="btn primary" onClick={() => go(index + 1)} disabled={index === last}>
          Próximo
        </button>
      </nav>
    </section>
  );
}
