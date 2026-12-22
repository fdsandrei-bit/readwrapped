import type { ReactNode } from 'react';
import { coverGridColumns, coversForDisplay, type ShareModel } from '../lib/share';
import { Cover } from './Cover';

interface Props {
  model: ShareModel;
  /** Conteúdo exclusivo da tela (ex.: seletor de país) entre o título e o número grande. */
  before?: ReactNode;
  /** Conteúdo exclusivo da tela (ex.: botões) depois do texto. */
  after?: ReactNode;
  bigTestId?: string;
}

export function CoverGrid({ covers }: { covers: NonNullable<ShareModel['covers']> }) {
  const items = coversForDisplay(covers);
  const cols = coverGridColumns(items.length);
  return (
    <ul className="cover-grid" style={{ ['--cols' as string]: cols }} aria-label={`Capas dos ${covers.length} livros`} data-testid="cover-grid">
      {items.map((c, i) => (
        <li key={`${i}-${c.title}`}>
          {c.more ? (
            <div className="cover cover-fill cover-fallback" aria-label={`mais ${c.more} livros`}>
              +{c.more}
            </div>
          ) : (
            <Cover url={c.url} title={c.title} size="fill" />
          )}
        </li>
      ))}
    </ul>
  );
}

export function SlideView({ model, before, after, bigTestId }: Props) {
  return (
    <>
      <p className="slide-eyebrow">{model.eyebrow}</p>
      {before}
      {model.big && (
        <p className={model.bigSize === 'lg' ? 'big-text' : `big-number${model.covers?.length ? ' compact' : ''}`} data-testid={bigTestId}>
          {model.big}
        </p>
      )}
      {model.hero && (
        <div className="hero-book" data-testid="hero-book">
          <Cover url={model.hero.url} title={model.hero.title} size="hero" />
          <p className="slide-text">{model.hero.title}</p>
          <p className="slide-sub">{model.hero.subtitle}</p>
        </div>
      )}
      {model.text && <p className={`slide-text${model.textSize === 'lg' ? ' large' : ''}`}>{model.text}</p>}
      {model.sub && <p className="slide-sub">{model.sub}</p>}
      {model.rows && (
        <dl className="favorites">
          {model.rows.map((r) => (
            <div key={r.label}>
              <dt>{r.label}</dt>
              <dd>
                {r.value}
                {r.note ? <small> · {r.note}</small> : null}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {model.covers && model.covers.length > 0 && <CoverGrid covers={model.covers} />}
      {after}
      {model.fine && <p className="fine">{model.fine}</p>}
    </>
  );
}
