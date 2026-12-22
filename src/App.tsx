import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AccountBar, type SyncState } from './components/AccountBar';
import { AddBookFlow } from './components/AddBookFlow';
import { LibraryScreen } from './components/LibraryScreen';
import { LoginScreen } from './components/LoginScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { ResultsCarousel } from './components/ResultsCarousel';
import { clearAllAppData, readRaw, writeRaw } from './lib/cache';
import { deleteAccount, deleteRemoteData, fetchRemote, hydrate, pushBooks, pushFavorite, pushProfile } from './lib/remote';
import { loadBooks, loadFavorites, loadProfile, saveBooks, saveFavorites, saveProfile } from './lib/storage';
import { getSupabase } from './lib/supabase';
import type { BookEntry, Profile } from './types';

type Screen = 'profile' | 'add' | 'library' | 'results';

function firstScreen(profile: Profile | null, books: BookEntry[]): Screen {
  if (!profile) return 'profile';
  return books.length > 0 ? 'library' : 'add';
}

/**
 * Fluxo:
 *  0) (se o Supabase estiver configurado) Entrar com e-mail + código, ou continuar sem conta
 *  1) Perfil (nome, idade, país)
 *  2) Adicionar o primeiro livro
 *  3) Assim que existe 1 livro, o botão "Ver meus resultados" é habilitado (e continua disponível com 2, 3, … livros)
 *
 * O localStorage continua sendo a cópia de trabalho (rápida e offline); com conta, cada mudança também vai para o Supabase.
 */
export function App() {
  const db = getSupabase();
  // undefined = ainda descobrindo se há sessão salva
  const [session, setSession] = useState<Session | null | undefined>(db ? undefined : null);
  const [guest, setGuest] = useState(() => readRaw('guest') === '1');
  const [loginOpen, setLoginOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [sync, setSync] = useState<SyncState>('idle');

  const [profile, setProfile] = useState<Profile | null>(loadProfile);
  const [books, setBooks] = useState<BookEntry[]>(loadBooks);
  const [screen, setScreen] = useState<Screen>(() => firstScreen(loadProfile(), loadBooks()));
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const userId = session?.user.id ?? null;
  const hasBooks = books.length > 0;

  // ---- fila de gravações na nuvem (em ordem; cada uma envia o estado completo, então um erro se corrige no próximo envio)
  const queue = useRef<Promise<void>>(Promise.resolve());
  const enqueue = useCallback(
    (job: () => Promise<void>) => {
      if (!db || !userId) return Promise.resolve();
      setSync('saving');
      const run = queue.current.then(job).then(
        () => setSync((s) => (s === 'error' ? s : 'saved')),
        () => setSync('error'),
      );
      queue.current = run;
      return run;
    },
    [db, userId],
  );

  // ---- sessão
  useEffect(() => {
    if (!db) return;
    let active = true;
    db.auth.getSession().then(({ data }) => active && setSession(data.session));
    const { data: sub } = db.auth.onAuthStateChange((_event, s) => active && setSession(s));
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [db]);

  // ---- depois do login: traz a nuvem, soma o que só existe neste aparelho e envia o que faltar
  useEffect(() => {
    if (!db || !userId) {
      setHydrated(false);
      return;
    }
    let active = true;
    setHydrated(false);
    (async () => {
      try {
        const remote = await fetchRemote(db);
        const merged = hydrate(remote, { profile: loadProfile(), books: loadBooks(), favorites: loadFavorites() });
        if (!active) return;
        if (merged.profile) saveProfile(merged.profile);
        saveBooks(merged.books);
        saveFavorites(merged.favorites);
        setProfile(merged.profile);
        setBooks(merged.books);
        setScreen(firstScreen(merged.profile, merged.books));
        setHydrated(true);
        if (merged.needsUpload) {
          await enqueue(async () => {
            if (merged.profile) await pushProfile(db, userId, merged.profile);
            await pushBooks(db, userId, merged.books);
            for (const [year, id] of Object.entries(merged.favorites)) await pushFavorite(db, userId, Number(year), id);
          });
        }
      } catch {
        if (!active) return;
        // sem rede ou erro do servidor: segue com a cópia local e avisa
        setSync('error');
        setHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [db, userId, enqueue]);

  // ---- ações
  function handleProfile(p: Profile) {
    const editing = profile !== null;
    saveProfile(p);
    setProfile(p);
    setScreen(editing ? (hasBooks ? 'library' : 'add') : 'add');
    if (db && userId) void enqueue(() => pushProfile(db, userId, p));
  }

  function handleBookSaved(book: BookEntry) {
    const next = [...books, book];
    saveBooks(next);
    setBooks(next);
    setJustAddedId(book.id);
    setScreen('library');
    if (db && userId) void enqueue(() => pushBooks(db, userId, next));
  }

  function handleDelete(id: string) {
    const next = books.filter((b) => b.id !== id);
    saveBooks(next);
    setBooks(next);
    setJustAddedId(null);
    if (next.length === 0) setScreen('add');
    if (db && userId) void enqueue(() => pushBooks(db, userId, next));
  }

  function resetLocalState() {
    clearAllAppData();
    setProfile(null);
    setBooks([]);
    setJustAddedId(null);
    setScreen('profile');
  }

  function handleReset() {
    if (db && userId) void enqueue(() => deleteRemoteData(db, userId));
    resetLocalState();
  }

  async function handleSignOut() {
    if (!db) return;
    await queue.current; // deixa terminar o que está sendo salvo
    await db.auth.signOut();
    resetLocalState();
    setGuest(false);
    setLoginOpen(false);
    setSync('idle');
  }

  async function handleDeleteAccount() {
    if (!db) return;
    if (!window.confirm('Excluir sua conta e todos os seus dados da nuvem? Isso não pode ser desfeito.')) return;
    try {
      await queue.current;
      await deleteAccount(db);
    } catch {
      window.alert('Não foi possível excluir a conta agora. Tente de novo em instantes.');
      return;
    }
    await db.auth.signOut();
    resetLocalState();
    setGuest(false);
    setLoginOpen(false);
    setSync('idle');
  }

  function continueAsGuest() {
    writeRaw('guest', '1');
    setGuest(true);
    setLoginOpen(false);
  }

  // ---- telas
  if (db && session === undefined) return <main className="app"><p className="muted loading" role="status">Carregando…</p></main>;

  if (db && !session && (!guest || loginOpen)) {
    return (
      <main className="app">
        <LoginScreen db={db} onGuest={continueAsGuest} />
      </main>
    );
  }

  if (db && session && !hydrated) return <main className="app"><p className="muted loading" role="status">Carregando seus livros…</p></main>;

  return (
    <main className="app">
      {db && (
        <AccountBar
          email={session?.user.email ?? null}
          sync={sync}
          onSignOut={handleSignOut}
          onDeleteAccount={handleDeleteAccount}
          onLogin={() => setLoginOpen(true)}
        />
      )}

      {screen === 'profile' && (
        <ProfileScreen
          initial={profile}
          cloud={!!session}
          onSubmit={handleProfile}
          onCancel={profile ? () => setScreen(hasBooks ? 'library' : 'add') : undefined}
        />
      )}

      {screen === 'add' && profile && (
        <AddBookFlow
          isFirst={!hasBooks}
          hasBooks={hasBooks}
          onSaved={handleBookSaved}
          onCancel={() => setScreen('library')}
          onShowResults={() => setScreen('results')}
        />
      )}

      {screen === 'library' && profile && (
        <LibraryScreen
          profile={profile}
          books={books}
          justAddedId={justAddedId}
          onAdd={() => {
            setJustAddedId(null);
            setScreen('add');
          }}
          onShowResults={() => setScreen('results')}
          onDelete={handleDelete}
          onEditProfile={() => setScreen('profile')}
          onReset={handleReset}
        />
      )}

      {screen === 'results' && profile && hasBooks && (
        <ResultsCarousel
          profile={profile}
          books={books}
          onBack={() => setScreen('library')}
          onFavoriteChange={(year, id) => db && userId && void enqueue(() => pushFavorite(db, userId, year, id))}
        />
      )}
    </main>
  );
}
