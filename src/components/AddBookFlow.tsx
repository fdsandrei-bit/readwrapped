import { useEffect, useMemo, useRef, useState } from 'react';
import { confirmEdition, coverUrlForId, listEditions, runPool, searchWorks, workPagesMedian } from '../lib/booksApi';
import { CATEGORIES, deriveCategory } from '../lib/category';
import { filterByLanguage, groupEditions, type EditionGroup } from '../lib/editions';
import { resolvePages, validPages, type ResolvedPages } from '../lib/pages';
import { newId } from '../lib/storage';
import { fmtInt, toISODate } from '../lib/stats';
import type { BookEntry, Edition, PagesSource, Work } from '../types';
import { Cover } from './Cover';

type Step = 'search' | 'editions' | 'details' | 'manual';
type Status = 'idle' | 'loading' | 'error' | 'done';

interface Props {
  isFirst: boolean;
  hasBooks: boolean;
  onSaved: (book: BookEntry) => void;
  onCancel: () => void;
  onShowResults: () => void;
}

const VISIBLE_GROUPS = 12;
const EDITIONS_PER_GROUP = 3;

const STEP_LABELS: { step: Step; label: string }[] = [
  { step: 'search', label: 'Buscar' },
  { step: 'editions', label: 'Edição' },
  { step: 'details', label: 'Datas' },
];

export function AddBookFlow({ isFirst, hasBooks, onSaved, onCancel, onShowResults }: Props) {
  const [step, setStep] = useState<Step>('search');

  // 1) busca
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<{ status: Status; works: Work[] }>({ status: 'idle', works: [] });
  const searchReq = useRef(0);

  // 2) edições
  const [work, setWork] = useState<Work | null>(null);
  const [editions, setEditions] = useState<Edition[]>([]);
  const [edStatus, setEdStatus] = useState<Status>('idle');
  const [showAllLangs, setShowAllLangs] = useState(false);
  const [showAllGroups, setShowAllGroups] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [picking, setPicking] = useState(false);
  const attempted = useRef<Set<string>>(new Set());
  const currentWork = useRef<string | null>(null);

  // 3) detalhes
  const [edition, setEdition] = useState<Edition | null>(null);
  const [resolved, setResolved] = useState<ResolvedPages>({ pages: null, source: null, estimated: false });

  useEffect(() => {
    const q = query.trim();
    const id = ++searchReq.current;
    if (q.length < 3) {
      setSearch({ status: 'idle', works: [] });
      return;
    }
    const timer = setTimeout(async () => {
      setSearch((s) => ({ ...s, status: 'loading' }));
      try {
        const works = await searchWorks(q);
        if (id === searchReq.current) setSearch({ status: 'done', works });
      } catch {
        if (id === searchReq.current) setSearch({ status: 'error', works: [] });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [query]);

  const visibleEditions = useMemo(() => filterByLanguage(editions, showAllLangs), [editions, showAllLangs]);
  const groups = useMemo(() => groupEditions(visibleEditions), [visibleEditions]);

  // Confirma na BrasilAPI só a edição principal de cada grupo visível (no máximo 3 chamadas ao mesmo tempo).
  useEffect(() => {
    if (step !== 'editions' || groups.length === 0) return;
    const targets = groups
      .slice(0, VISIBLE_GROUPS)
      .map((g) => g.editions[0])
      .filter((e) => e.isbn13 && !attempted.current.has(e.key));
    if (targets.length === 0) return;
    targets.forEach((e) => attempted.current.add(e.key));
    void runPool(targets, 3, async (e) => {
      const confirmed = await confirmEdition(e);
      if (confirmed === e || currentWork.current !== e.workKey) return;
      setEditions((prev) => prev.map((x) => (x.key === confirmed.key ? confirmed : x)));
    });
  }, [groups, step]);

  async function pickWork(w: Work) {
    currentWork.current = w.key;
    attempted.current = new Set();
    setWork(w);
    setEditions([]);
    setEdStatus('loading');
    setShowAllLangs(false);
    setShowAllGroups(false);
    setExpanded(new Set());
    setStep('editions');
    try {
      const list = await listEditions(w.key);
      if (currentWork.current !== w.key) return;
      setEditions(list);
      setEdStatus('done');
    } catch {
      if (currentWork.current === w.key) setEdStatus('error');
    }
  }

  async function pickEdition(e: Edition) {
    if (!work) return;
    setPicking(true);
    const confirmed = e.confirmedBy === 'open-library' && e.isbn13 ? await confirmEdition(e) : e;
    setPicking(false);
    setEdition(confirmed);
    setResolved(resolvePages(confirmed, workPagesMedian(editions, work)));
    setStep('details');
  }

  function goBack() {
    if (step === 'details') setStep('editions');
    else if (step === 'editions') setStep('search');
    else if (step === 'manual') setStep('search');
    else onCancel();
  }

  const stepIndex = STEP_LABELS.findIndex((s) => s.step === step);

  return (
    <section className="screen add" aria-labelledby="add-title">
      <header className="topbar">
        <div>
          <p className="eyebrow">Meu Ano em Livros</p>
          <h1 id="add-title">{isFirst ? 'Adicione seu primeiro livro' : 'Adicionar livro'}</h1>
        </div>
        <button type="button" className="btn primary small" onClick={onShowResults} disabled={!hasBooks} data-testid="show-results-add" title={hasBooks ? undefined : 'Adicione ao menos 1 livro'}>
          Ver resultados
        </button>
      </header>
      {!hasBooks && <p className="hint center">O botão “Ver resultados” é liberado assim que você registrar o primeiro livro — mesmo que seja só um.</p>}

      {step !== 'manual' && (
        <ol className="steps" aria-label="Etapas">
          {STEP_LABELS.map((s, i) => (
            <li key={s.step} className={i === stepIndex ? 'current' : i < stepIndex ? 'done' : ''} aria-current={i === stepIndex ? 'step' : undefined}>
              <span className="dot">{i + 1}</span> {s.label}
            </li>
          ))}
        </ol>
      )}

      <div className="nav-row">
        <button type="button" className="btn ghost small" onClick={goBack}>
          ← {step === 'search' ? (hasBooks ? 'Cancelar' : 'Voltar') : 'Voltar'}
        </button>
      </div>

      {step === 'search' && (
        <div>
          <label className="field">
            <span>Qual livro você leu?</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Digite o título (ex.: Dom Casmurro)" autoFocus aria-label="Buscar livro pelo título" />
          </label>

          {search.status === 'loading' && <p className="status" role="status">Buscando…</p>}
          {search.status === 'error' && (
            <div className="banner warn" role="alert">
              Não conseguimos consultar o catálogo agora. Verifique sua conexão e tente de novo, ou{' '}
              <button type="button" className="link" onClick={() => setStep('manual')}>
                cadastre o livro manualmente
              </button>
              .
            </div>
          )}
          {search.status === 'done' && search.works.length === 0 && <p className="status">Nenhum resultado para “{query.trim()}”. Tente outro trecho do título.</p>}

          <ul className="result-list" aria-label="Obras encontradas">
            {search.works.map((w) => (
              <li key={w.key}>
                <button type="button" className="work-card" onClick={() => void pickWork(w)}>
                  <Cover url={coverUrlForId(w.coverId, 'S')} title={w.title} />
                  <span className="work-info">
                    <strong>{w.title}</strong>
                    <span className="muted">{w.authors.slice(0, 2).join(', ') || 'Autor não informado'}</span>
                    <span className="muted">
                      {w.firstPublishYear ? `${w.firstPublishYear} · ` : ''}
                      {w.editionCount > 0 ? `${w.editionCount} edições` : 'edições não informadas'}
                    </span>
                  </span>
                  <span className="chev" aria-hidden="true">›</span>
                </button>
              </li>
            ))}
          </ul>

          <p className="center">
            <button type="button" className="link" onClick={() => setStep('manual')}>
              Não encontrei meu livro — cadastrar manualmente
            </button>
          </p>
        </div>
      )}

      {step === 'editions' && work && (
        <div>
          <div className="work-head">
            <Cover url={coverUrlForId(work.coverId, 'S')} title={work.title} />
            <div>
              <h2>{work.title}</h2>
              <p className="muted">{work.authors.slice(0, 2).join(', ')}</p>
            </div>
          </div>
          <p className="lead small">Escolha a edição que você leu (as páginas dependem da editora).</p>

          {edStatus === 'loading' && <p className="status" role="status">Carregando edições…</p>}
          {edStatus === 'error' && (
            <div className="banner warn" role="alert">
              Não conseguimos carregar as edições.{' '}
              <button type="button" className="link" onClick={() => void pickWork(work)}>
                Tentar de novo
              </button>{' '}
              ou{' '}
              <button type="button" className="link" onClick={() => setStep('manual')}>
                cadastrar manualmente
              </button>
              .
            </div>
          )}
          {edStatus === 'done' && editions.length === 0 && (
            <div className="banner warn">
              Esta obra não tem edições listadas.{' '}
              <button type="button" className="link" onClick={() => setStep('manual')}>
                Cadastrar manualmente
              </button>
            </div>
          )}

          {picking && <p className="status" role="status">Confirmando dados da edição…</p>}

          <div className="groups">
            {(showAllGroups ? groups : groups.slice(0, VISIBLE_GROUPS)).map((g) => (
              <GroupCard
                key={g.id}
                group={g}
                expanded={expanded.has(g.id)}
                disabled={picking}
                onToggle={() =>
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(g.id)) next.delete(g.id);
                    else next.add(g.id);
                    return next;
                  })
                }
                onPick={(e) => void pickEdition(e)}
              />
            ))}
          </div>

          {groups.length > VISIBLE_GROUPS && !showAllGroups && (
            <p className="center">
              <button type="button" className="btn ghost small" onClick={() => setShowAllGroups(true)}>
                Ver mais editoras ({groups.length - VISIBLE_GROUPS})
              </button>
            </p>
          )}

          {edStatus === 'done' && editions.length > 0 && (
            <p className="center footer-links">
              {!showAllLangs && editions.some((e) => e.language !== null && e.language !== 'por') && (
                <button type="button" className="link" onClick={() => setShowAllLangs(true)}>
                  Não encontrei minha edição — mostrar outros idiomas
                </button>
              )}{' '}
              <button type="button" className="link" onClick={() => setStep('manual')}>
                Cadastrar manualmente
              </button>
            </p>
          )}
        </div>
      )}

      {step === 'details' && work && edition && (
        <DetailsForm
          mode="edition"
          title={edition.title || work.title}
          subtitle={`${work.authors[0] ?? 'Autor desconhecido'}${edition.publisher ? ` · ${edition.publisher}` : ''}${edition.publishYear ? ` · ${edition.publishYear}` : ''}`}
          coverUrl={edition.coverUrl ?? coverUrlForId(work.coverId, 'S')}
          resolved={resolved}
          defaultCategory={deriveCategory(work.subjects)}
          onSubmit={({ pages, pagesSource, category, startDate, finishDate }) =>
            onSaved({
              id: newId(),
              workKey: work.key,
              editionKey: edition.key,
              isbn13: edition.isbn13,
              title: edition.title || work.title,
              author: work.authors[0] ?? 'Autor desconhecido',
              publisher: edition.publisher,
              publishYear: edition.publishYear,
              language: edition.language,
              coverUrl: edition.coverUrl ?? coverUrlForId(work.coverId),
              pages,
              pagesSource,
              category,
              startDate,
              finishDate,
              source: 'edition_picked',
            })
          }
        />
      )}

      {step === 'manual' && (
        <DetailsForm
          mode="manual"
          title=""
          subtitle=""
          coverUrl={null}
          resolved={{ pages: null, source: null, estimated: false }}
          defaultCategory="Outros"
          onSubmit={({ title, author, publisher, pages, category, startDate, finishDate }) =>
            onSaved({
              id: newId(),
              workKey: null,
              editionKey: null,
              isbn13: null,
              title: title ?? '',
              author: author || 'Autor desconhecido',
              publisher: publisher || null,
              publishYear: null,
              language: null,
              coverUrl: null,
              pages,
              pagesSource: 'manual',
              category,
              startDate,
              finishDate,
              source: 'manual',
            })
          }
        />
      )}
    </section>
  );
}

function badgeFor(e: Edition): string | null {
  if (e.confirmedBy === 'cbl') return 'Confirmada pela CBL';
  if (e.confirmedBy === 'mercado-editorial') return 'Confirmada (Mercado Editorial)';
  return null;
}

function GroupCard({ group, expanded, disabled, onToggle, onPick }: { group: EditionGroup; expanded: boolean; disabled: boolean; onToggle: () => void; onPick: (e: Edition) => void }) {
  const shown = expanded ? group.editions : group.editions.slice(0, EDITIONS_PER_GROUP);
  return (
    <article className="group card">
      <header className="group-head">
        <Cover url={group.editions.find((e) => e.coverUrl)?.coverUrl ?? null} title={group.publisher} size="sm" />
        <h3>{group.publisher}</h3>
        <span className="muted">{group.editions.length === 1 ? '1 edição' : `${group.editions.length} edições`}</span>
      </header>
      <ul className="edition-list">
        {shown.map((e) => {
          const badge = badgeFor(e);
          return (
            <li key={e.key} className="edition-row">
              <div className="edition-meta">
                <span>
                  {e.publishYear ?? 'Ano n/i'} · {e.format ?? 'Formato n/i'} · {e.pages ? `${fmtInt(e.pages)} páginas` : 'Páginas n/i'}
                </span>
                <span className="muted small">
                  {e.language ? e.language.toUpperCase() : 'Idioma n/i'}
                  {e.isbn13 ? ` · ISBN ${e.isbn13}` : ''}
                </span>
                {badge && <span className="badge ok">{badge}</span>}
              </div>
              <button type="button" className="btn secondary small" disabled={disabled} onClick={() => onPick(e)} aria-label={`Escolher edição ${group.publisher} ${e.publishYear ?? ''}`}>
                Escolher
              </button>
            </li>
          );
        })}
      </ul>
      {group.editions.length > EDITIONS_PER_GROUP && (
        <button type="button" className="link" onClick={onToggle}>
          {expanded ? 'Mostrar menos' : `Ver as outras ${group.editions.length - EDITIONS_PER_GROUP} edições`}
        </button>
      )}
    </article>
  );
}

interface DetailsValues {
  title?: string;
  author?: string;
  publisher?: string;
  pages: number;
  pagesSource: PagesSource;
  category: string;
  startDate: string | null;
  finishDate: string;
}

interface DetailsProps {
  mode: 'edition' | 'manual';
  title: string;
  subtitle: string;
  coverUrl: string | null;
  resolved: ResolvedPages;
  defaultCategory: string;
  onSubmit: (v: DetailsValues) => void;
}

function DetailsForm({ mode, title, subtitle, coverUrl, resolved, defaultCategory, onSubmit }: DetailsProps) {
  const today = toISODate(new Date());
  const [bookTitle, setBookTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [publisher, setPublisher] = useState('');
  const [pages, setPages] = useState(resolved.pages !== null ? String(resolved.pages) : '');
  const [category, setCategory] = useState(defaultCategory);
  const [startDate, setStartDate] = useState('');
  const [finishDate, setFinishDate] = useState(today);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    const p = validPages(pages);
    if (mode === 'manual' && !bookTitle.trim()) next.title = 'Informe o título.';
    if (p === null) next.pages = 'Informe o número de páginas (1 a 5000).';
    if (!finishDate) next.finish = 'Informe quando terminou.';
    else if (finishDate > today) next.finish = 'A data de término não pode ser no futuro.';
    if (startDate && finishDate && startDate > finishDate) next.start = 'O início não pode ser depois do término.';
    setErrors(next);
    if (Object.keys(next).length > 0 || p === null) return;

    const source: PagesSource = mode === 'edition' && resolved.pages === p && resolved.source ? resolved.source : 'manual';
    onSubmit({
      title: bookTitle.trim(),
      author: author.trim(),
      publisher: publisher.trim(),
      pages: p,
      pagesSource: source,
      category,
      startDate: startDate || null,
      finishDate,
    });
  }

  return (
    <form className="card form" onSubmit={submit} noValidate>
      {mode === 'edition' ? (
        <div className="work-head">
          <Cover url={coverUrl} title={title} />
          <div>
            <h2>{title}</h2>
            <p className="muted">{subtitle}</p>
          </div>
        </div>
      ) : (
        <>
          <h2>Cadastro manual</h2>
          <p className="muted">Use quando não achar o livro ou a edição no catálogo.</p>
          <label className="field">
            <span>Título</span>
            <input type="text" value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} maxLength={160} aria-invalid={!!errors.title} />
            {errors.title && <small className="error" role="alert">{errors.title}</small>}
          </label>
          <label className="field">
            <span>Autor</span>
            <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={120} />
          </label>
          <label className="field">
            <span>Editora (opcional)</span>
            <input type="text" value={publisher} onChange={(e) => setPublisher(e.target.value)} maxLength={120} />
          </label>
        </>
      )}

      <label className="field">
        <span>Páginas</span>
        <input type="number" inputMode="numeric" min={1} max={5000} value={pages} onChange={(e) => setPages(e.target.value)} aria-invalid={!!errors.pages} />
        {mode === 'edition' && resolved.estimated && <small className="hint">Estimativa: média das edições desta obra. Ajuste se souber o número da sua edição.</small>}
        {mode === 'edition' && resolved.pages === null && <small className="hint">Esta edição não informa as páginas. Digite o número que aparece no seu livro.</small>}
        {errors.pages && <small className="error" role="alert">{errors.pages}</small>}
      </label>

      <label className="field">
        <span>Categoria</span>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>

      <div className="row-2">
        <label className="field">
          <span>Começou em (opcional)</span>
          <input type="date" value={startDate} max={today} onChange={(e) => setStartDate(e.target.value)} aria-invalid={!!errors.start} />
          {errors.start && <small className="error" role="alert">{errors.start}</small>}
        </label>
        <label className="field">
          <span>Terminou em</span>
          <input type="date" value={finishDate} max={today} onChange={(e) => setFinishDate(e.target.value)} aria-invalid={!!errors.finish} />
          {errors.finish && <small className="error" role="alert">{errors.finish}</small>}
        </label>
      </div>

      <div className="actions">
        <button type="submit" className="btn primary big" data-testid="save-book">
          Salvar livro
        </button>
      </div>
    </form>
  );
}
