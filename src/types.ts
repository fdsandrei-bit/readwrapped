export type PagesSource = 'edition' | 'brasilapi' | 'work_median' | 'manual';
export type ConfirmedBy = 'cbl' | 'mercado-editorial' | 'open-library' | 'google-books' | 'none';

export interface Profile {
  name: string;
  age: number;
  countryCode: string;
  createdAt: string;
}

/** Obra (agrupa várias edições) vinda da busca da Open Library. */
export interface Work {
  key: string; // ex.: OL45804W
  title: string;
  authors: string[];
  firstPublishYear: number | null;
  subjects: string[];
  coverId: number | null;
  editionCount: number;
  pagesMedian: number | null;
}

/** Edição específica de uma obra. */
export interface Edition {
  key: string; // ex.: OL7353617M
  workKey: string;
  title: string;
  publisher: string | null;
  publishYear: number | null;
  language: string | null; // código de 3 letras, ex.: por, eng
  format: string | null;
  isbn13: string | null;
  pages: number | null;
  pagesSource: PagesSource | null;
  coverUrl: string | null;
  confirmedBy: ConfirmedBy;
}

export interface BookEntry {
  id: string;
  workKey: string | null;
  editionKey: string | null;
  isbn13: string | null;
  title: string;
  author: string;
  publisher: string | null;
  publishYear: number | null;
  language: string | null;
  coverUrl: string | null;
  pages: number;
  pagesSource: PagesSource;
  category: string;
  startDate: string | null; // YYYY-MM-DD
  finishDate: string; // YYYY-MM-DD
  source: 'edition_picked' | 'manual';
}

export interface CountryBenchmark {
  countryCode: string;
  countryName: string;
  /** "do Brasil", "dos Estados Unidos", "da França", "de Portugal" */
  of: string;
  /** "ao Brasil", "aos Estados Unidos", "à França", "a Portugal" */
  to: string;
  avgBooksPerYear: number;
  source: string;
  isDefault?: boolean;
}
