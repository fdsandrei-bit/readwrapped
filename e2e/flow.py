"""
Teste de ponta a ponta do fluxo principal, com as APIs externas simuladas.
Uso:  npm run build && npx vite preview --port 4173 &  ;  python3 -I e2e/flow.py
Requer: playwright (python) e um Chrome/Chromium.
"""
import json
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("BASE_URL", "http://localhost:4173/")
SHOTS = os.environ.get("SHOTS_DIR", "/tmp/e2e-shots")
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
os.makedirs(SHOTS, exist_ok=True)

SEARCH = {
    "numFound": 2,
    "docs": [
        {"key": "/works/OL1W", "title": "Dom Casmurro", "author_name": ["Machado de Assis"], "first_publish_year": 1899,
         "edition_count": 5, "cover_i": 111, "subject": ["Fiction", "Brazilian fiction"], "number_of_pages_median": 208},
        {"key": "/works/OL2W", "title": "Dom Casmurro: edição comentada", "author_name": ["Machado de Assis"],
         "first_publish_year": 2008, "edition_count": 1, "subject": ["Fiction"]},
    ],
}

EDITIONS = {
    "size": 5,
    "entries": [
        {"key": "/books/OL10M", "title": "Dom Casmurro", "publishers": ["Principis"], "publish_date": "2019",
         "isbn_13": ["9786555522242"], "languages": [{"key": "/languages/por"}], "physical_format": "Paperback"},
        {"key": "/books/OL11M", "title": "Dom Casmurro", "publishers": ["Principis"], "publish_date": "2015",
         "number_of_pages": 200, "languages": [{"key": "/languages/por"}]},
        {"key": "/books/OL12M", "title": "Dom Casmurro", "publishers": ["Editora Ática"], "publish_date": "1999",
         "number_of_pages": 190, "languages": [{"key": "/languages/por"}]},
        {"key": "/books/OL13M", "title": "Dom Casmurro", "publishers": ["Penguin"], "publish_date": "2010",
         "number_of_pages": 250, "languages": [{"key": "/languages/eng"}]},
        {"key": "/books/OL14M", "title": "Dom Casmurro", "publishers": ["Rocco"], "publish_date": "2005",
         "languages": [{"key": "/languages/por"}]},
    ],
}

problems = []


def check(cond, label):
    print(("PASS  " if cond else "FAIL  ") + label)
    if not cond:
        problems.append(label)


def mock_apis(page, search_fails=False):
    def fulfill(route, body, status=200):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(body))

    page.route(re.compile(r"https://openlibrary\.org/search\.json.*"),
               lambda r: r.abort() if search_fails else fulfill(r, SEARCH))
    page.route(re.compile(r"https://openlibrary\.org/works/OL1W/editions\.json.*"), lambda r: fulfill(r, EDITIONS))
    # Playwright avalia as rotas da última registrada para a primeira: a genérica vem ANTES da específica.
    page.route(re.compile(r"https://brasilapi\.com\.br/.*"), lambda r: fulfill(r, {"message": "não encontrado"}, 404))
    page.route(re.compile(r"https://brasilapi\.com\.br/api/isbn/v1/9786555522242"),
               lambda r: fulfill(r, {"publisher": "Principis", "page_count": 215, "year": 2019, "provider": "cbl"}))
    page.route(re.compile(r"https://covers\.openlibrary\.org/.*"), lambda r: r.abort())


def add_book_via_search(page, edition_button_name, expect_pages_text=None):
    page.get_by_label("Buscar livro pelo título").fill("dom casmurro")
    page.get_by_role("button", name=re.compile(r"^Dom Casmurro\b.*Machado")).first.click()
    expect(page.get_by_role("heading", name="Principis")).to_be_visible()
    page.get_by_role("button", name=re.compile(edition_button_name)).first.click()
    expect(page.get_by_test_id("save-book")).to_be_visible()
    if expect_pages_text is not None:
        expect(page.get_by_label("Páginas")).to_have_value(expect_pages_text)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="pt-BR", reduced_motion="reduce")
    page = ctx.new_page()
    console_errors = []
    page.on("pageerror", lambda e: console_errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
    mock_apis(page)

    # 1) Perfil
    page.goto(BASE)
    expect(page.get_by_role("heading", name="Vamos começar")).to_be_visible()
    page.screenshot(path=f"{SHOTS}/01-perfil.png")
    page.get_by_role("button", name="Continuar").click()
    check(page.get_by_text("Conte como podemos te chamar.").is_visible(), "perfil: valida nome vazio")
    check(page.get_by_text("Informe uma idade entre 5 e 120 anos.").is_visible(), "perfil: valida idade vazia")
    page.get_by_label("Seu nome").fill("Ana")
    page.get_by_label("Sua idade").fill("34")
    check(page.get_by_label("Seu país").input_value() == "BR", "perfil: país padrão é Brasil")
    page.get_by_label("Seu país").select_option("PT")
    page.get_by_role("button", name="Continuar").click()

    # 2) Primeiro livro: botão de resultados ainda desabilitado
    expect(page.get_by_role("heading", name="Adicione seu primeiro livro")).to_be_visible()
    check(page.get_by_test_id("show-results-add").is_disabled(), "primeiro livro: 'Ver resultados' começa desabilitado")
    page.screenshot(path=f"{SHOTS}/02-primeiro-livro.png")

    # 3) Busca → obra → edição (com confirmação pela CBL)
    page.get_by_label("Buscar livro pelo título").fill("dom casmurro")
    work_btn = page.get_by_role("button", name=re.compile(r"^Dom Casmurro\b.*Machado")).first
    expect(work_btn).to_be_visible()
    page.screenshot(path=f"{SHOTS}/03-obras.png")
    work_btn.click()
    expect(page.get_by_role("heading", name="Principis")).to_be_visible()
    for name in ["Editora Ática", "Rocco"]:
        check(page.get_by_role("heading", name=name).is_visible(), f"edições: grupo '{name}' listado")
    check(not page.get_by_role("heading", name="Penguin").is_visible(), "edições: outros idiomas ficam ocultos por padrão")
    expect(page.get_by_text("Confirmada pela CBL")).to_be_visible()
    check(True, "edições: selo 'Confirmada pela CBL' apareceu")
    expect(page.get_by_text("215 páginas")).to_be_visible()
    check(True, "edições: páginas vieram da BrasilAPI (215)")
    page.screenshot(path=f"{SHOTS}/04-edicoes.png", full_page=True)
    page.get_by_role("button", name=re.compile("mostrar outros idiomas")).click()
    check(page.get_by_role("heading", name="Penguin").is_visible(), "edições: 'mostrar outros idiomas' revela Penguin")

    # escolhe a edição Principis 2019 (a confirmada)
    page.get_by_role("button", name=re.compile(r"Escolher edição Principis 2019")).click()
    expect(page.get_by_test_id("save-book")).to_be_visible()
    check(page.get_by_label("Páginas").input_value() == "215", "detalhes: páginas preenchidas (215)")
    check(page.get_by_label("Categoria").input_value() == "Ficção e Literatura", "detalhes: categoria derivada dos assuntos")
    page.screenshot(path=f"{SHOTS}/05-detalhes.png", full_page=True)
    page.get_by_test_id("save-book").click()

    # 4) Biblioteca: botão de resultados HABILITADO após o primeiro livro
    expect(page.get_by_text("Primeiro livro registrado!")).to_be_visible()
    show = page.get_by_test_id("show-results")
    check(show.is_visible() and show.is_enabled(), "após o 1º livro: 'Ver meus resultados' aparece e está habilitado")
    page.screenshot(path=f"{SHOTS}/06-biblioteca.png", full_page=True)

    # 5) Resultados com 1 único livro
    show.click()
    expect(page.get_by_test_id("slide-total")).to_be_visible()
    check(page.get_by_test_id("total-books").inner_text() == "1", "resultados (1 livro): total = 1")
    check(page.get_by_test_id("cover-grid").locator("li").count() == 1, "resultados (1 livro): cartão 1 mostra a capa do livro")
    check("215" in page.get_by_test_id("slide-total").inner_text(), "resultados (1 livro): total de páginas = 215")
    page.screenshot(path=f"{SHOTS}/07-resultado-1.png")
    seen = ["total"]
    for sid in ["pace", "highlights", "projection", "brazil", "country", "age", "badge", "favoriteBook"]:
        page.get_by_role("button", name="Próximo").click()
        expect(page.get_by_test_id(f"slide-{sid}")).to_be_visible()
        seen.append(sid)
        if sid == "country":
            page.get_by_label("País para comparar").select_option("FR")
            check("França" in page.get_by_test_id("slide-country").inner_text(), "resultados: seletor de país atualiza a comparação")
            page.screenshot(path=f"{SHOTS}/08-pais.png")
        if sid == "projection":
            txt = page.get_by_test_id("slide-projection").inner_text()
            check(("Ainda é cedo" in txt) or ("≈" in txt), "resultados (1 livro): projeção não quebra")
        if sid == "badge":
            check(page.get_by_test_id("badge-label").inner_text() == "Leitor Casual", "resultados (1 livro): selo Leitor Casual")
        if sid == "favoriteBook":
            check(page.get_by_test_id("hero-book").is_visible(), "resultados (1 livro): favorito já vem escolhido")
    check(len(seen) == 9, "resultados: 9 cartões percorridos")
    check(page.get_by_role("button", name="Próximo").is_disabled(), "resultados: 'Próximo' desabilita no último cartão")
    page.screenshot(path=f"{SHOTS}/09-selo.png")
    page.get_by_role("button", name="Voltar aos meus livros").click()

    # 5b) cartão 1 mostra a capa do livro
    # (verificado de novo no teste de compartilhamento: e2e/share.py)

    # 6) Segundo livro (edição sem páginas → estimativa da obra) e resultados atualizados
    page.get_by_test_id("add-another").click()
    check(page.get_by_test_id("show-results-add").is_enabled(), "2º livro: 'Ver resultados' já está habilitado no cadastro")
    page.get_by_label("Buscar livro pelo título").fill("dom casmurro")
    page.get_by_role("button", name=re.compile(r"^Dom Casmurro\b.*Machado")).first.click()
    expect(page.get_by_text("215 páginas")).to_be_visible()  # confirmação da CBL já aplicada
    page.get_by_role("button", name=re.compile(r"Escolher edição Rocco 2005")).first.click()
    expect(page.get_by_test_id("save-book")).to_be_visible()
    est = page.get_by_label("Páginas").input_value()
    print("      (valor estimado exibido:", est, ")")
    # mediana de [215 (CBL), 200, 190, 250] = (200 + 215) / 2 = 207,5 -> 208
    check(est == "208", "2º livro: páginas estimadas pela mediana das edições (208)")
    check(page.get_by_text("Estimativa: média das edições").is_visible(), "2º livro: aviso de estimativa visível")
    page.get_by_test_id("save-book").click()
    expect(page.get_by_text("Livro adicionado.")).to_be_visible()
    page.get_by_test_id("show-results").click()
    check(page.get_by_test_id("total-books").inner_text() == "2", "resultados (2 livros): total = 2")
    page.get_by_role("button", name="← Meus livros").click()

    # 7) Cadastro manual e falha da API de busca
    page.unroute_all()
    mock_apis(page, search_fails=True)
    page.get_by_test_id("add-another").click()
    page.get_by_label("Buscar livro pelo título").fill("qualquer livro")
    expect(page.get_by_text("Não conseguimos consultar o catálogo agora.")).to_be_visible()
    check(True, "API fora do ar: mensagem de erro com atalho para o modo manual")
    page.get_by_role("button", name="cadastre o livro manualmente").click()
    page.get_by_role("button", name="Salvar livro").click()
    check(page.get_by_text("Informe o título.").is_visible(), "manual: valida título")
    page.get_by_label("Título").fill("Livro de um amigo")
    page.get_by_label("Autor").fill("Fulano")
    page.get_by_label("Páginas").fill("123")
    page.get_by_role("button", name="Salvar livro").click()
    expect(page.get_by_text("Livro de um amigo")).to_be_visible()
    check(True, "manual: livro salvo sem depender de API")

    # 8) Persistência após recarregar
    page.reload()
    expect(page.get_by_role("heading", name="Olá, Ana")).to_be_visible()
    check(page.get_by_test_id("show-results").is_enabled(), "recarregar: perfil e livros persistem")
    check(page.locator(".book-item").count() == 3, "recarregar: 3 livros na lista")

    # 9) Sem erros de JS
    check(len(console_errors) == 0, f"sem erros de JavaScript no console {console_errors[:3] if console_errors else ''}")
    browser.close()

print()
if problems:
    print(f"{len(problems)} verificação(ões) falharam:")
    for x in problems:
        print(" -", x)
    sys.exit(1)
print("Todas as verificações passaram.")
