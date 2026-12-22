# Documentação do Produto — "Meu Ano em Livros" (Wrapped de Leitura)

> Versão 2 — o cadastro de livros agora segue o fluxo **buscar → escolher a obra → escolher a edição (editora)**, sem digitação manual. A Google Books deixou de ser a fonte principal.

## 1. Visão geral

Plataforma web onde o leitor cadastra os livros que leu ao longo do ano e recebe, a qualquer momento, um painel estilo **"Spotify Wrapped"** com estatísticas pessoais de leitura, comparação com médias nacionais e internacionais e uma projeção de quanto vai ler até 31/12.

**Premissa central: nenhum dado é gerado por IA.** Tudo é calculado por regras matemáticas simples em cima de:
1. Livros e edições que o usuário **escolhe** numa lista (não digita);
2. Metadados de edições vindos de APIs públicas gratuitas: **Open Library** (busca e lista de edições) e **BrasilAPI** (confirmação por ISBN, que consulta a CBL), com cache compartilhado;
3. Uma tabela de benchmarks (Brasil + outros países) curada manualmente a partir de pesquisas públicas.

---

## 2. Personas e objetivo

- **Leitor casual**: quer ver "quantos livros li esse ano" de forma bonita.
- **Leitor engajado**: quer comparar o ritmo com outros leitores, entender seus gêneros favoritos e saber se vai bater a meta anual.

Objetivo: retrato visual do comportamento de leitura, disponível em qualquer época do ano.

---

## 3. Escopo funcional

### 3.1 MVP

- Cadastro simples de usuário: nome + idade (opcionais).
- **Cadastro de livro por escolha**: o usuário busca pelo título, escolhe a obra, escolhe a edição (editora, ano, formato) e informa as datas. Páginas, autor, editora, capa e categoria vêm da edição escolhida.
- Painel com total de livros, total de páginas, média de páginas por dia, categoria e autor mais lidos, projeção até 31/12, comparação com o Brasil (padrão) e seletor de país.
- Persistência local, sem backend próprio.

### 3.2 V2

- Comparação por faixa etária, streak, mês mais produtivo, selo de leitor, comparação ano a ano, card compartilhável, gráfico mensal, equivalências lúdicas.
- Fonte adicional de edições (Hardcover, ver seção 5.1), se a cobertura do MVP for insuficiente.

---

## 4. Modelo de dados

### 4.1 `User`
| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| id | string (uuid) | sim | gerado no client |
| name | string | não | só exibição |
| age | number | não | comparação por faixa etária |
| createdAt | datetime | sim | |

### 4.2 `BookEntry` (livro lido pelo usuário)
| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| id | string (uuid) | sim | |
| userId | string | sim | |
| workKey | string | não | id da obra na Open Library (ex.: `OL45804W`) |
| editionKey | string | não | id da edição escolhida |
| isbn13 | string | não | ISBN da edição escolhida |
| title | string | sim | copiado da edição |
| author | string | sim | copiado da obra |
| publisher | string | não | copiado da edição |
| publishYear | number | não | |
| language | string | não | ex.: `por`, `eng` |
| coverUrl | string | não | |
| pages | number | sim | ver `pagesSource` |
| pagesSource | enum | sim | `edition` \| `brasilapi` \| `work_median` \| `manual` |
| category | enum (lista fixa) | sim | ver seção 5.5 |
| startDate | date | não | |
| finishDate | date | sim | define o ano de leitura |
| source | enum | sim | `edition_picked` \| `manual` |

### 4.3 `WorkCache` (cache compartilhado)
Chave: `work:{workKey}`

| Campo | Tipo | Observação |
|---|---|---|
| title, authors[] | — | da busca |
| firstPublishYear | number | |
| subjects[] | string[] | brutos, usados para derivar `category` |
| category | enum | derivada pelo dicionário da seção 5.5 |
| pagesMedian | number \| null | mediana de páginas entre as edições da obra |
| editionKeys[] | string[] | referências às edições |
| fetchedAt | datetime | |

### 4.4 `EditionCache` (cache compartilhado)
Chave: `edition:{isbn13 ou editionKey}`

| Campo | Tipo | Observação |
|---|---|---|
| editionKey, isbn13 | string | |
| publisher, publishYear, language | — | |
| format | string \| null | capa dura, brochura, e-book, se disponível |
| pages | number \| null | |
| pagesSource | enum | mesmo enum do `BookEntry` |
| coverUrl | string \| null | |
| confirmedBy | enum | `cbl` \| `mercado-editorial` \| `open-library` \| `google-books` \| `none` |
| fetchedAt | datetime | |

### 4.5 `CountryBenchmark` (tabela estática, seção 6) e `AgeBenchmark` (seção 7)
Inalterados.

---

## 5. Integração com fontes de livros (sem custo, sem IA)

### 5.1 Fontes e papéis

| Fonte | Papel | Observações |
|---|---|---|
| **Open Library — Search API** | Busca por título; devolve **obras** e, pelo campo `editions`, as edições que casam com a busca | Gratuita, sem chave. A documentação avisa que a API está em desenvolvimento e o esquema pode mudar |
| **Open Library — Works API** | Lista completa de edições de uma obra: `/works/{id}/editions.json` | Fonte para a lista "todas as edições" |
| **BrasilAPI — ISBN** | Confirma/completa uma edição por ISBN. Consulta CBL, Mercado Editorial, Open Library e Google Books; `?providers=cbl` força a CBL | Não busca por título. A CBL é a agência oficial do ISBN no Brasil |
| **Open Library — Covers API** | Capa por ISBN | |
| Google Books | Não é chamada diretamente. Só entra como um dos provedores da BrasilAPI | Motivo: devolve volumes soltos, sem agrupar por obra |
| Hardcover (GraphQL) | **V2, opcional**. Edições com editora, páginas, idioma e formato | Exige token e limita a 60 req/min; o token não pode ficar exposto no front-end (precisaria de proxy) |
| **Amazon** | **Descartada** | Ver 5.7 |

### 5.2 Fluxo de cadastro (4 passos)

1. **Buscar**: o usuário digita o título (debounce 400 ms). Consulta primeiro o cache; se vazio, chama a busca da Open Library priorizando `lang=por`, pedindo `fields=key,title,author_name,first_publish_year,edition_count,cover_i,subject,editions`.
2. **Escolher a obra**: cards com capa, título, autor, ano e nº de edições. Uma obra aparece uma única vez, mesmo com dezenas de edições.
3. **Escolher a edição**: lista de edições da obra (via `editions` da busca; se vier incompleta, `/works/{id}/editions.json`), **agrupada por editora**. Cada linha mostra editora · ano · formato · páginas · selo de confirmação (ex.: "confirmada pela CBL"). Ao abrir a lista, o app confirma em segundo plano, via BrasilAPI, apenas as edições **visíveis na tela**, não todas.
4. **Datas e salvar**: início (opcional) e término. O `BookEntry` guarda uma cópia dos dados da edição escolhida.

Se o usuário não achar a edição que leu: botão "Não encontrei minha edição" mostra as edições de outros idiomas e, por último, o formulário manual.

### 5.3 Regras de agrupamento e ordenação das edições

- Normalizar editora (minúsculas, sem acento, sem "ltda", "editora", "edições", pontuação) e agrupar por editora normalizada; dentro do grupo, ordenar por ano decrescente.
- Descartar edições sem título ou idioma conflitante com a busca.
- Ordem dos grupos: (1) idioma português, (2) edições com páginas conhecidas, (3) confirmadas por CBL, (4) ano mais recente.
- Mostrar no máximo 12 grupos de início, com "ver mais".

### 5.4 Resolução de páginas (cascata, nesta ordem)

1. `number_of_pages` da própria edição na Open Library → `pagesSource = edition`.
2. Resposta da BrasilAPI por ISBN → `pagesSource = brasilapi`.
3. `pagesMedian` da obra, **exibido como estimativa** ("≈ 320 páginas, média das edições") → `pagesSource = work_median`.
4. O usuário informa → `pagesSource = manual`.

O painel final pode mostrar uma nota discreta quando alguma contagem de páginas for estimada ou manual.

### 5.5 Categoria (dicionário fixo, sem IA)

Os `subjects` da Open Library são livres e ruidosos. Mapeie para uma lista fixa de categorias por palavras-chave (comparação em minúsculas, em inglês e português), aplicando a **primeira** regra que casar, nesta ordem:

| Categoria | Palavras-chave (exemplos) |
|---|---|
| Quadrinhos e Mangá | comics, graphic novel, manga, quadrinhos |
| Infantojuvenil | juvenile, children, young adult, infantil, juvenil |
| Poesia | poetry, poems, poesia |
| Terror | horror, terror |
| Policial e Suspense | mystery, thriller, detective, crime, suspense, policial |
| Fantasia | fantasy, fantasia |
| Ficção Científica | science fiction, sci-fi, ficção científica |
| Romance | romance, love stories |
| Biografia e Memórias | biography, memoir, autobiography, biografia |
| História | history, história |
| Filosofia | philosophy, filosofia |
| Religião e Espiritualidade | religion, spirituality, bible, religião |
| Negócios e Economia | business, economics, management, finance, negócios |
| Autoajuda e Desenvolvimento | self-help, personal development, habits, autoajuda |
| Ciência | science, physics, biology, mathematics, ciência |
| Tecnologia | computers, programming, technology, tecnologia |
| Ficção e Literatura | fiction, literature, novels, ficção, literatura, romance brasileiro |
| Outros | (nenhuma regra casou) |

O usuário pode trocar a categoria escolhendo outra da lista (sem digitar).

### 5.6 Resiliência e custo

- Timeout de 6 s por chamada; em falha, seguir para o próximo passo da cascata, nunca travar o cadastro.
- Cache compartilhado (`work:` e `edition:`): a segunda pessoa a buscar o mesmo livro não gera nenhuma chamada externa.
- Confirmação por BrasilAPI apenas para edições visíveis ou escolhidas, para limitar o volume de chamadas.
- Mensagens de estado: carregando, sem resultados, serviço indisponível (com atalho para o modo manual).

### 5.7 Por que a Amazon não entra

- A API de catálogo da Amazon (Product Advertising API 5.0) foi **descontinuada** e substituída pela **Creators API**.
- A Creators API é voltada a afiliados: exige conta no programa Amazon Associates aprovada para o marketplace e pelo menos 10 vendas qualificadas nos últimos 30 dias. Um app de leitura sem vendas de afiliado não passa nesse critério, e perder o volume de vendas significa perder o acesso.
- Há também credenciais OAuth que não podem ficar expostas num front-end.
- Raspar o site da Amazon não é alternativa recomendada: quebra com frequência e tende a violar os termos de uso.

### 5.8 Checklist de validação (executar antes de construir)

Os endpoints abaixo vêm da documentação das APIs e **não foram testados de ponta a ponta** na preparação desta documentação. Validar:

- [ ] A busca da Open Library devolve `editions` com `publisher`, `number_of_pages`, `isbn` e idioma no formato esperado (ou se é preciso usar sempre `/works/{id}/editions.json`).
- [ ] O filtro/prioridade `lang=por` traz edições brasileiras no topo.
- [ ] A BrasilAPI responde com `publisher` e `page_count` (ou nomes equivalentes) e aceita `?providers=cbl`.
- [ ] As duas APIs aceitam chamadas **direto do navegador** (CORS). Se não, é preciso um proxy simples.
- [ ] O ambiente final (Claude Design) permite essas chamadas de rede.
- [ ] Cobertura real: testar os 12 livros abaixo e anotar quantas edições, editoras e contagens de páginas voltam.

Livros sugeridos para o teste: *Dom Casmurro* (Machado de Assis), *Torto Arado* (Itamar Vieira Junior), *O Pequeno Príncipe* (Saint-Exupéry), *Sapiens* (Yuval Noah Harari), *Hábitos Atômicos* (James Clear), *Mulheres que Correm com os Lobos* (Clarissa Pinkola Estés), *Drácula* (Bram Stoker), *A Revolução dos Bichos* (George Orwell), *Quarto de Despejo* (Carolina Maria de Jesus), *Capitães da Areia* (Jorge Amado), *Harry Potter e a Pedra Filosofal* (J. K. Rowling), *O Hobbit* (J. R. R. Tolkien).

Critério sugerido: se menos de 8 dos 12 trouxerem ao menos 2 editoras brasileiras com páginas, avaliar a fonte adicional (Hardcover via proxy) antes de construir.

---

## 6. Benchmarks de leitura por país

⚠️ **Aviso de honestidade estatística:** não existe fonte única, atualizada anualmente e com metodologia idêntica entre países. Os números abaixo vêm de pesquisas nacionais distintas, com anos e critérios diferentes (alguns contam só "livros por prazer", outros incluem didáticos). Apresentar ao usuário como **aproximado/ilustrativo**, com texto de rodapé.

Foram incluídos apenas os países da lista pedida para os quais foi possível localizar um número citável. Para Alemanha, Rússia, Polônia e Suíça só existem dados de "% de pessoas que leem" ou "minutos de leitura por dia", não comparáveis a "livros/ano".

### 6.1 Tabela principal — média de livros lidos por ano

| País | Média de livros/ano | Fonte | Ano |
|---|---|---|---|
| **Brasil** (default) | 4,36 — ⚠️ é livros **por leitor nos últimos 3 meses**, não uma média anual (ver nota abaixo) | Instituto Pró-Livro — Retratos da Leitura no Brasil, 6ª edição | 2024 |
| Estados Unidos | 12 | Pew Research Center — "Book Reading 2016" | 2016 |
| Canadá | 17 | Department of Canadian Heritage / BookNet Canada | 2005 |
| França | 17 | Ipsos para o Centre National du Livre | 2019 |
| Espanha | 9,9 | Federación de Gremios de Editores de España | 2021 |
| Itália | 13 | Compilação CEOWORLD Magazine (pesquisa multi-país) | 2024 |
| Chile | 5,3 | CNCA — Encuesta de Comportamiento Lector | 2014 |
| Argentina | 1,6 | Encuesta Nacional de Consumos Culturales | 2017 |
| Peru | 3,3 | IOP-PUCP | 2015 |
| México | 1,7 | INEGI — MOLEC | 2022 |
| Portugal | 8,5 | CERLALC | 2012 |
| Reino Unido | 15 | Compilação CEOWORLD Magazine / World Population Review | 2024 |

> **Correção da versão anterior:** a versão 1 descrevia o 4,36 como "ajustado para ano", mas nenhum ajuste foi feito. A pesquisa de 2024 mede livros por leitor em 3 meses, e as demais linhas são, em geral, médias anuais. Usar 4,36 como média anual do Brasil distorce a comparação (e o selo "Leitor Voraz", que usa esse valor). **Decisão pendente:** a edição de 2019 da mesma pesquisa reporta cerca de 5 livros por ano por brasileiro, sendo ~2,5 lidos inteiros; vale escolher qual métrica será o benchmark anual do Brasil e rotular de forma explícita no produto. Até lá, o JSON do prompt mantém 4,36 com a descrição correta.

### 6.2 Tabela secundária (opcional, % de adultos que leem ≥1 livro/ano)
Não entra nos cálculos. Suíça aparece entre os países com maior percentual da Europa (Eurostat) e os EUA em 75% (Pew, 2022). Alemanha, Rússia e Polônia ficam de fora até haver fonte primária comparável.

---

## 7. Benchmark por idade/perfil (Brasil)

Não existe tabela pública de "livros/ano por idade exata". A pesquisa Retratos da Leitura (2024) traz recortes qualitativos:

- Jovens de 11 a 17 anos são a faixa que mais lê (puxada por leitura escolar).
- A leitura cai de forma acentuada a partir dos 50 anos.
- Escolaridade: ensino superior ≈ 6,45 livros/ano; ensino fundamental ≈ 3,07.
- Idade média do leitor brasileiro: 37 anos.

Regra qualitativa (sem inventar número):

```
idade entre 11 e 17 → "Você está numa faixa etária que, no Brasil, lê mais que a média geral."
idade >= 50 → "A leitura tende a cair nessa faixa etária no Brasil — manter o ritmo já é um destaque."
caso contrário → "Você está na faixa mais comum de leitores no Brasil (25–49 anos)."
```

---

## 8. Lógica de cálculo (100% matemática, sem IA)

`anoReferencia` = ano corrente (ou selecionado).

```
livrosDoAno = BookEntry do usuário com year(finishDate) == anoReferencia
totalLivros = count(livrosDoAno)
totalPaginas = sum(pages)

diaAtual = hoje (ou 31/12 se o ano terminou)
diasDecorridos = max(1, diaAtual - 1º de janeiro)
mediaPaginasPorDia = totalPaginas / diasDecorridos

categoriaPrincipal = categoria mais frequente
autorPrincipal = autor mais frequente
editoraPrincipal = editora mais frequente   (novo, vem da edição escolhida)

diasRestantes = 31/12 - diaAtual
projecaoPaginasFimDeAno = totalPaginas + mediaPaginasPorDia * diasRestantes
paginasMediaPorLivro = totalPaginas / totalLivros   (fallback 300 se totalLivros == 0)
projecaoLivrosFimDeAno = arredondar(projecaoPaginasFimDeAno / paginasMediaPorLivro)

benchmarkAnual = CountryBenchmark[paisSelecionado].avgBooksPerYear
benchmarkAjustadoAoDia = benchmarkAnual * (diasDecorridos / 365)
diferencaPercentual = (totalLivros - benchmarkAjustadoAoDia) / benchmarkAjustadoAoDia * 100
```

Se `benchmarkAjustadoAoDia` for 0 ou o usuário não tiver livros, exibir mensagem neutra em vez de percentual.

Novo indicador: `paginasEstimadas = count(pagesSource em {work_median, manual})`. Se for maior que 0, exibir nota: "N livros com páginas estimadas ou informadas por você."

Selo de leitor (thresholds):
```
projecaoLivrosFimDeAno >= 2 * benchmarkAnual(Brasil) → "Leitor Voraz"
livros em >= 10 meses diferentes → "Leitor Constante"
maioria dos finishDate em sáb/dom → "Leitor de Fim de Semana"
senão → "Leitor Casual"
```

---

## 9. Telas / fluxo de UX

1. **Onboarding** — nome e idade opcionais.
2. **Meus livros** — lista do ano com capa, título, editora e páginas; botão "+ Adicionar livro".
3. **Adicionar livro** (4 passos, ver 5.2) — Buscar → Escolher a obra → Escolher a edição (agrupada por editora) → Datas.
   - Estados obrigatórios: carregando, sem resultados, API indisponível, edição sem páginas (oferecer estimativa ou informar), "Não encontrei minha edição".
4. **Painel / Wrapped** — carrossel:
   1. Total de livros e páginas
   2. Média de páginas/dia
   3. Categoria, autor e editora favoritos
   4. Projeção até o fim do ano
   5. Comparação com o Brasil
   6. Comparação com país selecionado
   7. Comparação por faixa etária (qualitativa)
   8. Selo de leitor
5. **Seletor de país** — dropdown sobre a tabela de benchmarks.

---

## 10. Arquitetura técnica sugerida (sem backend próprio, sem IA)

- **Frontend-only** (React) no Claude Design.
- **Camada de dados isolada** (`booksApi`): funções `searchWorks`, `listEditions`, `confirmEdition`, `resolvePages`, `deriveCategory`. Assim, trocar ou acrescentar uma fonte (por exemplo Hardcover) não mexe na interface.
- **Persistência pessoal**: `window.storage`, chave `books:{userId}`, não compartilhada.
- **Cache compartilhado**: `window.storage` com `shared: true` nas chaves `work:{workKey}` e `edition:{isbn13|editionKey}`. São dados públicos de catálogo, sem informação pessoal.
- **Chamadas externas** direto do cliente via `fetch`. Se a checklist 5.8 mostrar bloqueio de CORS ou de rede, é preciso um proxy leve; isso muda a arquitetura de "sem servidor" e deve ser decidido antes da construção.
- **Benchmarks** como JSON estático no código.

---

## 11. Roadmap sugerido

**Fase 0 (antes de construir):** executar a checklist 5.8 e decidir sobre proxy e fonte adicional.
**Fase 1 (MVP):** cadastro por busca → obra → edição, painel com totais, média, projeção e comparação com o Brasil.
**Fase 2:** seletor de país, comparação por idade, categoria/autor/editora principais.
**Fase 3:** selos, streaks, gráfico mensal, card compartilhável.

---

## 12. Limitações conhecidas

- A Open Library é colaborativa: títulos nacionais e independentes podem ter poucas edições, e algumas edições não trazem páginas. A cascata de 5.4 reduz o problema, mas não o elimina.
- Páginas estimadas pela mediana da obra são aproximação, e o produto deve sinalizá-las.
- A categoria é derivada de um dicionário de palavras-chave sobre `subjects` livres; algumas obras cairão em "Outros" ou numa categoria imprecisa, e o usuário pode corrigir pela lista.
- Comparações internacionais são aproximadas (pesquisas com metodologias e anos diferentes).
- Comparação por idade é qualitativa.
- Os endpoints e campos citados ainda precisam ser validados (5.8); a Open Library avisa que sua API de busca pode mudar.
