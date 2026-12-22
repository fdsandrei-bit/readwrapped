import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BENCHMARKS, countryName, getBenchmark } from '../data/benchmarks';
import { buildSlides, type SlideId } from '../lib/slides';
import { canShareFiles, downloadBlob, renderShareImage, shareOrDownload, themeGradientCss, themeOf } from '../lib/share';
import { booksOfYear, computeStats, pickBadge, yearsWithBooks } from '../lib/stats';
import { loadFavorites, saveFavorite } from '../lib/storage';
import type { BookEntry, CountryBenchmark, Profile } from '../types';
import { Cover } from './Cover';
import { SlideView } from './SlideView';

interface Props {
  profile: Profile;
  books: BookEntry[];
  onBack: () => void;
  onFavoriteChange?: (year: number, bookId: string) => void;
}

const BIG_TEST_IDS: Partial<Record<SlideId, string>> = {
  total: 'total-books',
  pace: 'pages-per-day',
  projection: 'projection-books',
  brazil: 'compare-pct',
  country: 'compare-pct',
  badge: 'badge-label',
};

export function ResultsCarousel({ profile, books, onBack, onFavoriteChange }: Props) {
  const today = useMemo(() => new Date(), []);
  const nowYear = today.getFullYear();
  const years = useMemo(() => yearsWithBooks(books), [books]);
  const [year, setYear] = useState<number>(years.includes(nowYear) ? nowYear : years[0]);
  const stats = useMemo(() => computeStats(books, year, today), [books, year, today]);
  const yearBooks = useMemo(() => booksOfYear(books, year), [books, year]);

  const brazil = getBenchmark('BR') as CountryBenchmark;
  const userBench = getBenchmark(profile.countryCode);
  const [compareCode, setCompareCode] = useState(userBench && userBench.countryCode !== 'BR' ? userBench.countryCode : 'US');
  const compareBench = getBenchmark(compareCode) ?? BENCHMARKS[1];
  const badge = useMemo(() => pickBadge(stats, brazil.avgBooksPerYear), [stats, brazil.avgBooksPerYear]);

  const [favorites, setFavorites] = useState<Record<string, string>>(loadFavorites);
  const favorite = useMemo(() => {
    const chosen = yearBooks.find((b) => b.id === favorites[String(year)]);
    if (chosen) return chosen;
    return yearBooks.length === 1 ? yearBooks[0] : null; // com um único livro, ele é o favorito
  }, [yearBooks, favorites, year]);

  function chooseFavorite(id: string) {
    saveFavorite(year, id);
    onFavoriteChange?.(year, id);
    setFavorites((prev) => ({ ...prev, [String(year)]: id }));
  }

  const slides = useMemo(
    () => buildSlides({ profile, yearBooks, stats, nowYear, brazil, compare: compareBench, badge, favorite }),
    [profile, yearBooks, stats, nowYear, brazil, compareBench, badge, favorite],
  );

  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);
  const last = slides.length - 1;
  const go = (i: number) => setIndex(Math.max(0, Math.min(last, i)));
  const slide = slides[index];

  // compartilhar
  const [sharing, setSharing] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null });
  const nativeShare = useMemo(() => canShareFiles(), []);
  useEffect(() => setSharing({ busy: false, message: null }), [index, year]);

  async function exportImage(mode: 'share' | 'download') {
    setSharing({ busy: true, message: null });
    let message: string;
    try {
      const blob = await renderShareImage(slide.model, slide.theme, `Meu Ano em Livros · ${year}`);
      const filename = `meu-ano-em-livros-${year}-${slide.id}.png`;
      if (mode === 'download') {
        downloadBlob(blob, filename);
        message = 'Imagem salva. É só postar nas suas redes.';
      } else {
        const result = await shareOrDownload(blob, filename, `Meu ano em livros ${year}`);
        message = result === 'shared' ? 'Compartilhado!' : result === 'downloaded' ? 'Imagem salva. É só postar nas suas redes.' : '';
      }
    } catch {
      message = 'Não foi possível gerar a imagem. Tente de novo.';
    }
    setSharing({ busy: false, message: message || null });
  }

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

  let before: ReactNode;
  let after: ReactNode;
  if (slide.id === 'country') {
    before = (
      <>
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
      </>
    );
  }
  if (slide.id === 'favoriteBook') {
    after = (
      <>
        <ul className="pick-grid" aria-label="Escolha seu livro favorito" data-testid="favorite-picker">
          {[...yearBooks]
            .sort((a, b) => a.finishDate.localeCompare(b.finishDate))
            .map((b) => (
              <li key={b.id}>
                <button type="button" className={`pick${favorite?.id === b.id ? ' selected' : ''}`} aria-pressed={favorite?.id === b.id} aria-label={`Escolher ${b.title} como favorito`} onClick={() => chooseFavorite(b.id)}>
                  <Cover url={b.coverUrl} title={b.title} size="fill" />
                </button>
              </li>
            ))}
        </ul>
        <button type="button" className="btn light" onClick={onBack}>
          Voltar aos meus livros
        </button>
      </>
    );
  }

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
        className="slide"
        style={{ background: themeGradientCss(slide.theme), color: themeOf(slide.theme).text }}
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
        <SlideView model={slide.model} before={before} after={after} bigTestId={BIG_TEST_IDS[slide.id]} />
      </div>

      <div className="share-bar">
        {nativeShare && (
          <button type="button" className="btn primary" onClick={() => void exportImage('share')} disabled={!slide.shareable || sharing.busy} data-testid="share-native">
            {sharing.busy ? 'Gerando imagem…' : 'Compartilhar'}
          </button>
        )}
        <button
          type="button"
          className={`btn ${nativeShare ? 'secondary' : 'primary'}`}
          onClick={() => void exportImage('download')}
          disabled={!slide.shareable || sharing.busy}
          data-testid="share-download"
        >
          {sharing.busy && !nativeShare ? 'Gerando imagem…' : nativeShare ? 'Baixar imagem' : 'Baixar imagem para compartilhar'}
        </button>
      </div>
      <p className="share-status" role="status" aria-live="polite">
        {!slide.shareable ? slide.shareHint : sharing.message}
      </p>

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
