import type { CountryBenchmark } from '../types';

/**
 * Benchmarks de livros lidos por ano.
 * ATENÇÃO: as fontes usam metodologias, anos e públicos diferentes. Trate como aproximação.
 * Brasil (7,91) = livros por ano entre LEITORES declarados, inteiros (4,22) ou em partes (3,69) — Retratos da Leitura 2024 (em 2019: 9,08).
 *   Não é a média da população toda (3,96), que inclui quem não lê.
 * Decisão pendente: ver README ("Benchmark do Brasil").
 */
export const BENCHMARKS: CountryBenchmark[] = [
  { countryCode: 'BR', countryName: 'Brasil', of: 'do Brasil', to: 'ao Brasil', avgBooksPerYear: 7.91, source: 'Instituto Pró-Livro — Retratos da Leitura no Brasil, 6ª edição, 2024 (média anual entre leitores declarados, livros inteiros ou em partes)', isDefault: true },
  { countryCode: 'US', countryName: 'Estados Unidos', of: 'dos Estados Unidos', to: 'aos Estados Unidos', avgBooksPerYear: 12, source: 'Pew Research Center, 2016' },
  { countryCode: 'CA', countryName: 'Canadá', of: 'do Canadá', to: 'ao Canadá', avgBooksPerYear: 17, source: 'Department of Canadian Heritage / BookNet Canada, 2005' },
  { countryCode: 'FR', countryName: 'França', of: 'da França', to: 'à França', avgBooksPerYear: 17, source: 'Ipsos para o Centre National du Livre, 2019' },
  { countryCode: 'ES', countryName: 'Espanha', of: 'da Espanha', to: 'à Espanha', avgBooksPerYear: 9.9, source: 'Federación de Gremios de Editores de España, 2021' },
  { countryCode: 'IT', countryName: 'Itália', of: 'da Itália', to: 'à Itália', avgBooksPerYear: 13, source: 'Compilação CEOWORLD Magazine, 2024' },
  { countryCode: 'CL', countryName: 'Chile', of: 'do Chile', to: 'ao Chile', avgBooksPerYear: 5.3, source: 'CNCA — Encuesta de Comportamiento Lector, 2014' },
  { countryCode: 'AR', countryName: 'Argentina', of: 'da Argentina', to: 'à Argentina', avgBooksPerYear: 1.6, source: 'Encuesta Nacional de Consumos Culturales, 2017' },
  { countryCode: 'PE', countryName: 'Peru', of: 'do Peru', to: 'ao Peru', avgBooksPerYear: 3.3, source: 'IOP-PUCP, 2015' },
  { countryCode: 'MX', countryName: 'México', of: 'do México', to: 'ao México', avgBooksPerYear: 1.7, source: 'INEGI — MOLEC, 2022' },
  { countryCode: 'PT', countryName: 'Portugal', of: 'de Portugal', to: 'a Portugal', avgBooksPerYear: 8.5, source: 'CERLALC, 2012' },
  { countryCode: 'GB', countryName: 'Reino Unido', of: 'do Reino Unido', to: 'ao Reino Unido', avgBooksPerYear: 15, source: 'Compilação CEOWORLD Magazine / World Population Review, 2024' },
];

export const DEFAULT_COUNTRY = 'BR';

/** Países que o usuário pode escolher no perfil, incluindo os sem benchmark comparável. */
export const NO_BENCHMARK_COUNTRIES = [
  { countryCode: 'DE', countryName: 'Alemanha' },
  { countryCode: 'RU', countryName: 'Rússia' },
  { countryCode: 'PL', countryName: 'Polônia' },
  { countryCode: 'CH', countryName: 'Suíça' },
  { countryCode: 'XX', countryName: 'Outro país' },
];

export interface CountryOption {
  countryCode: string;
  countryName: string;
  hasBenchmark: boolean;
}

export function profileCountryOptions(): CountryOption[] {
  const withBench = BENCHMARKS.map((b) => ({ countryCode: b.countryCode, countryName: b.countryName, hasBenchmark: true }));
  const without = NO_BENCHMARK_COUNTRIES.map((c) => ({ ...c, hasBenchmark: false }));
  const sorted = [...withBench, ...without.filter((c) => c.countryCode !== 'XX')].sort((a, b) => a.countryName.localeCompare(b.countryName, 'pt-BR'));
  // Brasil primeiro (padrão), "Outro país" por último.
  const br = sorted.filter((c) => c.countryCode === 'BR');
  const rest = sorted.filter((c) => c.countryCode !== 'BR');
  return [...br, ...rest, { countryCode: 'XX', countryName: 'Outro país', hasBenchmark: false }];
}

export function getBenchmark(code: string): CountryBenchmark | undefined {
  return BENCHMARKS.find((b) => b.countryCode === code);
}

export function countryName(code: string): string {
  return (
    BENCHMARKS.find((b) => b.countryCode === code)?.countryName ??
    NO_BENCHMARK_COUNTRIES.find((c) => c.countryCode === code)?.countryName ??
    'seu país'
  );
}
