import { useMemo } from 'react';
import { fmtDateBR, fmtInt } from '../lib/stats';
import type { BookEntry, Profile } from '../types';
import { Cover } from './Cover';

interface Props {
  profile: Profile;
  books: BookEntry[];
  justAddedId: string | null;
  onAdd: () => void;
  onShowResults: () => void;
  onDelete: (id: string) => void;
  onEditProfile: () => void;
  onReset: () => void;
}

export function LibraryScreen({ profile, books, justAddedId, onAdd, onShowResults, onDelete, onEditProfile, onReset }: Props) {
  const sorted = useMemo(() => [...books].sort((a, b) => b.finishDate.localeCompare(a.finishDate)), [books]);
  const firstBook = books.length === 1 && justAddedId !== null;

  return (
    <section className="screen library" aria-labelledby="library-title">
      <header className="topbar">
        <div>
          <p className="eyebrow">Meu Ano em Livros</p>
          <h1 id="library-title">Olá, {profile.name}</h1>
        </div>
        <button type="button" className="btn ghost small" onClick={onEditProfile}>
          Editar perfil
        </button>
      </header>

      {justAddedId && (
        <div className="banner success" role="status">
          {firstBook ? (
            <>
              <strong>Primeiro livro registrado!</strong> Seus resultados já estão disponíveis — você pode vê-los agora ou continuar adicionando livros.
            </>
          ) : (
            <>
              <strong>Livro adicionado.</strong> Os resultados já levam em conta esse livro.
            </>
          )}
        </div>
      )}

      <div className="actions stack">
        <button type="button" className="btn primary big" onClick={onShowResults} data-testid="show-results">
          Ver meus resultados
        </button>
        <button type="button" className="btn secondary" onClick={onAdd} data-testid="add-another">
          + Adicionar outro livro
        </button>
      </div>

      <h2 className="section-title">
        Seus livros <span className="count">{books.length}</span>
      </h2>

      <ul className="book-list">
        {sorted.map((b) => (
          <li key={b.id} className={`book-item${b.id === justAddedId ? ' highlight' : ''}`}>
            <Cover url={b.coverUrl} title={b.title} />
            <div className="book-info">
              <strong className="book-title">{b.title}</strong>
              <span className="muted">
                {b.author}
                {b.publisher ? ` · ${b.publisher}` : ''}
                {b.publishYear ? ` · ${b.publishYear}` : ''}
              </span>
              <span className="muted">
                {b.pagesSource === 'work_median' ? '≈ ' : ''}
                {fmtInt(b.pages)} páginas · {b.category}
              </span>
              <span className="muted">Terminado em {fmtDateBR(b.finishDate)}</span>
            </div>
            <button
              type="button"
              className="btn ghost small"
              aria-label={`Remover ${b.title}`}
              onClick={() => {
                if (window.confirm(`Remover "${b.title}" da sua lista?`)) onDelete(b.id);
              }}
            >
              Remover
            </button>
          </li>
        ))}
      </ul>

      <footer className="foot">
        <button type="button" className="link danger" onClick={() => window.confirm('Apagar seu perfil e seus livros (na nuvem também, se você estiver com conta) e o cache deste navegador?') && onReset()}>
          Apagar meus dados
        </button>
      </footer>
    </section>
  );
}
