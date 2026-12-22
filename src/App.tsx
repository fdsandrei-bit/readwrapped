import { useState } from 'react';
import { AddBookFlow } from './components/AddBookFlow';
import { LibraryScreen } from './components/LibraryScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { ResultsCarousel } from './components/ResultsCarousel';
import { clearAllAppData } from './lib/cache';
import { loadBooks, loadProfile, saveBooks, saveProfile } from './lib/storage';
import type { BookEntry, Profile } from './types';

type Screen = 'profile' | 'add' | 'library' | 'results';

/**
 * Fluxo:
 *  1) Perfil (nome, idade, país)
 *  2) Adicionar o primeiro livro
 *  3) Assim que existe 1 livro, o botão "Ver meus resultados" é habilitado (e continua disponível com 2, 3, … livros)
 */
export function App() {
  const [profile, setProfile] = useState<Profile | null>(loadProfile);
  const [books, setBooks] = useState<BookEntry[]>(loadBooks);
  const [screen, setScreen] = useState<Screen>(() => {
    if (!loadProfile()) return 'profile';
    return loadBooks().length > 0 ? 'library' : 'add';
  });
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const hasBooks = books.length > 0;

  function handleProfile(p: Profile) {
    const editing = profile !== null;
    saveProfile(p);
    setProfile(p);
    setScreen(editing ? (hasBooks ? 'library' : 'add') : 'add');
  }

  function handleBookSaved(book: BookEntry) {
    const next = [...books, book];
    saveBooks(next);
    setBooks(next);
    setJustAddedId(book.id);
    setScreen('library');
  }

  function handleDelete(id: string) {
    const next = books.filter((b) => b.id !== id);
    saveBooks(next);
    setBooks(next);
    setJustAddedId(null);
    if (next.length === 0) setScreen('add');
  }

  function handleReset() {
    clearAllAppData();
    setProfile(null);
    setBooks([]);
    setJustAddedId(null);
    setScreen('profile');
  }

  return (
    <main className="app">
      {screen === 'profile' && (
        <ProfileScreen initial={profile} onSubmit={handleProfile} onCancel={profile ? () => setScreen(hasBooks ? 'library' : 'add') : undefined} />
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

      {screen === 'results' && profile && hasBooks && <ResultsCarousel profile={profile} books={books} onBack={() => setScreen('library')} />}
    </main>
  );
}
