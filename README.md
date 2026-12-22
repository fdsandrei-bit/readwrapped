# Meu Ano em Livros

Um "Wrapped" de leitura pessoal, no estilo do Spotify Wrapped, que funciona **em qualquer data do ano**. A pessoa registra os livros que leu e vê estatísticas, comparações com a leitura de outros países e uma projeção até 31/12.

**Sem IA e sem servidor próprio.** Tudo é calculado por regras matemáticas no navegador, e, sem conta, os dados ficam no `localStorage` de quem usa. Com conta (opcional, Supabase), eles também são salvos na nuvem.

## Fluxo

1. **Perfil**: nome, idade e país (Brasil é o padrão).
2. **Primeiro livro**: busca pelo título → escolhe a obra → escolhe a **edição por editora** → informa as datas. Nada de digitar dados do livro (só no cadastro manual, que é o último recurso).
3. **Resultados**: o botão **"Ver meus resultados"** é liberado assim que existe **1 livro** e continua disponível com 2, 3, 4… livros. Antes do primeiro livro ele aparece desabilitado.

Os resultados são um carrossel de 9 cartões: total de livros e páginas **com as capas de todos os livros lidos**, páginas por dia, destaques (categoria, autor e editora), projeção até o fim do ano, comparação com o Brasil, comparação com outro país à escolha, comparação por faixa etária, selo de leitor e **livro favorito do ano** (a pessoa escolhe entre as capas; com um único livro ele já vem escolhido). Tudo funciona com um único livro; a projeção avisa quando há poucos dados.

## Conta e nuvem (opcional)

Com o Supabase configurado, a pessoa pode **entrar com o e-mail** (código enviado por e-mail, sem senha) e ter perfil, livros e favorito salvos na nuvem, abrindo em qualquer aparelho. Também pode **continuar sem conta**. Quem já usava sem conta e entra depois não perde nada: os dados do aparelho são enviados à conta. Há "Sair" (limpa o aparelho) e "Excluir conta" (apaga tudo, LGPD). Sem as variáveis `VITE_SUPABASE_*` o app roda só com `localStorage`.

Passo a passo de configuração: [`docs/supabase.md`](docs/supabase.md).

## Compartilhar

Cada cartão vira uma imagem vertical **PNG 1080×1920** (formato de stories), gerada no próprio navegador com canvas, sem dependências e sem servidor:

- **Compartilhar** abre o menu nativo do celular (Web Share com arquivo) e só aparece onde o navegador suporta.
- **Baixar imagem** salva o PNG para postar manualmente; é o caminho no computador.
- O cartão do livro favorito só pode ser compartilhado depois de escolher o livro.
- Com muitos livros, a grade do cartão 1 mostra até 48 capas e um bloco "+N" com o restante.
- O texto da imagem é o mesmo da tela (um único modelo alimenta as duas), então não há divergência.
- A escolha do favorito fica salva por ano no `localStorage`.

## Como rodar

```bash
npm install
npm run dev        # desenvolvimento
npm test           # testes unitários (vitest)
npm run build      # verificação de tipos + build de produção em dist/
npm run preview    # serve o build em http://localhost:4173
```

Teste de ponta a ponta (opcional, usa as APIs **simuladas**; precisa de Python com `playwright` e de um Chrome):

```bash
npm run build && npx vite preview --port 4173 &
python3 -I e2e/flow.py      # CHROME_PATH e BASE_URL são configuráveis por variável de ambiente
python3 -I e2e/share.py     # imagens de compartilhamento, capas e favorito (precisa de Pillow)

# login + sincronização, com o Supabase simulado (build à parte, porta 4174):
VITE_SUPABASE_URL=https://test.supabase.co VITE_SUPABASE_ANON_KEY=anon npx vite build --outDir dist-sb
npx vite preview --outDir dist-sb --port 4174 &
BASE_URL=http://localhost:4174/ python3 -I e2e/auth.py
```

## Fontes de dados dos livros

| Fonte | Para quê |
|---|---|
| [Open Library](https://openlibrary.org/developers/api) `search.json` | busca de **obras** (agrupa as edições) |
| Open Library `/works/{id}/editions.json` | lista de **edições** (editora, ano, idioma, formato, páginas, ISBN, capa) |
| [BrasilAPI](https://brasilapi.com.br) `/isbn/v1/{isbn}` | confirma editora e páginas por ISBN (consulta CBL, Mercado Editorial, Open Library e Google Books). A CBL prevalece em caso de divergência |

Páginas, em cascata: **edição → BrasilAPI → mediana das edições da obra (marcada como estimativa) → o usuário informa**. A categoria é derivada de um dicionário fixo de palavras-chave sobre os assuntos da obra (`src/lib/category.ts`), sem IA.

A Amazon foi descartada: a API de catálogo atual (Creators API) exige conta de afiliado aprovada e vendas qualificadas recentes. A especificação completa está em [`docs/especificacao.md`](docs/especificacao.md).

## Estrutura

```
src/
  App.tsx                    fluxo de telas (perfil → adicionar → biblioteca → resultados)
  components/                ProfileScreen, AddBookFlow, LibraryScreen, ResultsCarousel, SlideView, Cover
  supabase/migrations/       esquema do banco (tabelas, RLS, excluir conta)
  lib/                       lógica pura: stats, editions, pages, category, normalize
                             + slides (modelo dos 9 cartões) e share (imagem em canvas)
                             + booksApi (rede), cache e storage (localStorage)
  data/benchmarks.ts         benchmarks por país
  test/                      testes unitários
e2e/flow.py                  fluxo completo no navegador com APIs simuladas
e2e/share.py                 compartilhamento: PNGs, capas, favorito, Web Share
e2e/auth.py                  login por e-mail e sincronização (Supabase simulado)
docs/especificacao.md        especificação do produto
```

## O que mudou em relação à especificação

- **Cache no navegador, não compartilhado.** A especificação previa um cache compartilhado entre usuários (`window.storage` do Claude Design). Sem servidor isso não existe: o cache de catálogo fica no `localStorage` de cada pessoa.
- **Edições vêm de `/works/{id}/editions.json`**, e a busca só devolve obras. A especificação sugeria também o campo `editions` da busca; ele não foi usado porque seu formato não está bem documentado.
- **Dias decorridos contam o próprio dia** (1º de janeiro = dia 1; 31/12 = 365). A especificação usava `hoje − 1º de janeiro`.
- **Projeção com níveis de confiança:** antes de 30 dias do ano não há projeção; com 1 livro ela aparece com aviso; anos passados mostram o total real.
- **Perfil obrigatório** com nome, idade e país. Países sem benchmark comparável (Alemanha, Rússia, Polônia, Suíça, "Outro") podem ser escolhidos no perfil, e os resultados avisam que não há dados deles.

## Pendências e o que NÃO foi verificado

1. **As APIs reais não foram testadas.** O ambiente em que o código foi escrito não tinha acesso à Open Library nem à BrasilAPI. Os parsers seguem a documentação das duas e os testes usam respostas simuladas. Antes de confiar no catálogo: rode `npm run dev` e teste os 12 livros da checklist em `docs/especificacao.md` (seção 5.8), confirmando editoras, páginas e **CORS** (chamadas feitas direto do navegador). Se o CORS bloquear, será preciso um proxy simples.
2. **Benchmark do Brasil.** O valor 4,36 é de **livros por leitor nos últimos 3 meses** (Retratos da Leitura 2024), não uma média anual, e os demais países são médias anuais. Isso distorce a comparação e o selo "Leitor Voraz". Decida qual métrica usar (por exemplo, o dado de 2019: cerca de 5 livros por ano por brasileiro, ~2,5 lidos inteiros) e ajuste `src/data/benchmarks.ts`.
3. **Capas na imagem compartilhada (CORS) não foram verificadas ao vivo.** Para desenhar no canvas, o servidor da capa precisa enviar o cabeçalho CORS. Não consegui acessar `covers.openlibrary.org` daqui. O código trata a falha: a capa que não carregar vira um bloco com a inicial do título, e o resto da imagem sai normal. Se na prática todas falharem, será preciso um pequeno proxy de imagens. Teste no seu navegador com um livro real.
4. **O Supabase real não foi testado.** Os testes usam um Supabase simulado (auth e REST em memória), então a lógica de login, migração e sincronização está coberta, mas o seu projeto ainda não. Siga `docs/supabase.md` (inclusive o modelo de e-mail com `{{ .Token }}`) e o checklist ao final dele. As chamadas reais de `postgrest-js` (filtro `not.in`, `upsert` com `onConflict`) são o ponto mais provável de ajuste.
5. **Fontes dos benchmarks** têm anos e metodologias diferentes (alguns de 2005 a 2015). O app mostra a fonte e um aviso em cada comparação.
6. **Comparação por idade é qualitativa**: não existe dado público por idade exata.
