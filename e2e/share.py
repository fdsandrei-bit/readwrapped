"""
Teste de ponta a ponta do compartilhamento (imagem PNG dos cartões), capas e livro favorito.
Valida a imagem exportada pixel a pixel: tamanho 1080x1920, capas desenhadas, fallback sem CORS e "+N".
Uso: npm run build && npx vite preview --port 4173 &  ;  python3 -I e2e/share.py
Requer: playwright e Pillow (python) e um Chrome/Chromium.
"""
import io
import json
import os
import re
import sys
import threading
from datetime import date
from http.server import BaseHTTPRequestHandler, HTTPServer

from PIL import Image
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("BASE_URL", "http://localhost:4173/")
OUT = os.environ.get("SHOTS_DIR", "/tmp/e2e-share")
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
os.makedirs(OUT, exist_ok=True)
YEAR = date.today().year

RED, GREEN, CYAN, YELLOW = (220, 30, 30), (30, 200, 60), (20, 210, 220), (240, 220, 20)
problems = []


def check(cond, label):
    print(("PASS  " if cond else "FAIL  ") + label)
    if not cond:
        problems.append(label)


def png(color, w=200, h=300):
    buf = io.BytesIO()
    Image.new("RGB", (w, h), color).save(buf, "PNG")
    return buf.getvalue()


def count_near(path, color, tol=40):
    img = Image.open(path).convert("RGB")
    try:
        import numpy as np
        a = np.asarray(img).astype(int)
        d = abs(a[:, :, 0] - color[0]) + abs(a[:, :, 1] - color[1]) + abs(a[:, :, 2] - color[2])
        return int((d < tol).sum())
    except ImportError:
        c = 0
        for px in img.getdata():
            if abs(px[0] - color[0]) + abs(px[1] - color[1]) + abs(px[2] - color[2]) < tol:
                c += 1
        return c


class NoCorsHandler(BaseHTTPRequestHandler):
    """Serve uma imagem em OUTRA origem, sem cabeçalhos de CORS (o navegador deve recusá-la no canvas)."""

    def do_GET(self):
        body = png(YELLOW)
        self.send_response(200)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


NOCORS_PORT = 9099
server = HTTPServer(("127.0.0.1", NOCORS_PORT), NoCorsHandler)
threading.Thread(target=server.serve_forever, daemon=True).start()
NOCORS_URL = f"http://127.0.0.1:{NOCORS_PORT}/y.png"


def make_book(i, title, cover_url, finish):
    return {
        "id": f"b{i}", "workKey": None, "editionKey": None, "isbn13": None, "title": title, "author": f"Autor {i}",
        "publisher": "Editora X", "publishYear": 2020, "language": "por", "coverUrl": cover_url, "pages": 200 + i * 10,
        "pagesSource": "edition", "category": "Romance", "startDate": None, "finishDate": finish, "source": "edition_picked",
    }


PROFILE = {"name": "Ana", "age": 34, "countryCode": "BR", "createdAt": f"{YEAR}-01-01T00:00:00Z"}
BOOKS = [
    make_book(1, "Livro Vermelho", "https://covers.openlibrary.org/b/id/1-M.jpg", f"{YEAR}-02-10"),
    make_book(2, "Livro Verde", "https://covers.openlibrary.org/b/id/2-M.jpg", f"{YEAR}-03-10"),
    make_book(3, "Livro Ciano", "https://covers.openlibrary.org/b/id/3-M.jpg", f"{YEAR}-04-10"),
    make_book(4, "Livro Amarelo Sem CORS", NOCORS_URL, f"{YEAR}-05-10"),
    make_book(5, "Livro Sem Capa", None, f"{YEAR}-06-10"),
]


def route_covers(page):
    def cors_png(color):
        return lambda r: r.fulfill(status=200, content_type="image/png", body=png(color), headers={"access-control-allow-origin": "*"})

    page.route(re.compile(r"https://covers\.openlibrary\.org/b/id/1-M\.jpg"), cors_png(RED))
    page.route(re.compile(r"https://covers\.openlibrary\.org/b/id/2-M\.jpg"), cors_png(GREEN))
    page.route(re.compile(r"https://covers\.openlibrary\.org/b/id/3-M\.jpg"), cors_png(CYAN))
    # a capa "sem CORS" vem de um servidor real em outra porta (ver NoCorsHandler)
    page.route(re.compile(r"https://covers\.openlibrary\.org/b/id/(\d\d+)-M\.jpg"), cors_png((120, 160, 40)))


def seed(ctx, books, extra_js=""):
    ctx.add_init_script(
        "if (!localStorage.getItem('mael:v1:profile')) {"
        f" localStorage.setItem('mael:v1:profile', JSON.stringify({json.dumps(PROFILE)}));"
        f" localStorage.setItem('mael:v1:books', JSON.stringify({json.dumps(books)})); }}" + extra_js
    )


def open_results(page):
    page.goto(BASE)
    page.get_by_test_id("show-results").click()
    expect(page.get_by_test_id("slide-total")).to_be_visible()


def download(page, name):
    with page.expect_download() as d:
        page.get_by_test_id("share-download").click()
    path = f"{OUT}/{name}.png"
    d.value.save_as(path)
    return path


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox"])
    console_errors = []

    def new_page(ctx):
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: console_errors.append(str(e)))
        # o bloqueio de CORS da capa de teste "sem CORS" é esperado (o app cai no tile de reserva)
        expected = lambda t: "Failed to load resource" in t or (f":{NOCORS_PORT}/" in t and "blocked by CORS policy" in t)
        pg.on("console", lambda m: console_errors.append(m.text) if m.type == "error" and not expected(m.text) else None)
        route_covers(pg)
        return pg

    # ---------------- A) download: capas, CORS e favorito ----------------
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="pt-BR", reduced_motion="reduce", accept_downloads=True)
    seed(ctx, BOOKS)
    page = new_page(ctx)
    open_results(page)

    grid_items = page.get_by_test_id("cover-grid").locator("li").count()
    check(grid_items == 5, f"cartão 1: grade na tela mostra as capas dos 5 livros ({grid_items})")
    check(page.get_by_test_id("total-books").inner_text() == "5", "cartão 1: total = 5")
    page.screenshot(path=f"{OUT}/tela-total.png")
    check(page.get_by_test_id("share-native").count() == 0, "desktop sem Web Share: só o botão de baixar aparece")

    img = download(page, "total")
    w, h = Image.open(img).size
    check((w, h) == (1080, 1920), f"imagem do cartão 1 tem 1080x1920 ({w}x{h})")
    check(count_near(img, RED) > 30000, "imagem: capa vermelha foi desenhada")
    check(count_near(img, GREEN) > 30000, "imagem: capa verde foi desenhada")
    check(count_near(img, CYAN) > 30000, "imagem: capa ciano foi desenhada")
    check(count_near(img, YELLOW) < 500, "imagem: capa sem CORS NÃO foi desenhada (vira tile de fallback)")
    check(page.get_by_text("Imagem salva").is_visible(), "aviso 'Imagem salva' aparece depois do download")

    # percorre todos os cartões e exporta cada um
    ids = ["total", "pace", "highlights", "projection", "brazil", "country", "age", "badge", "favoriteBook"]
    sizes_ok = True
    for i, sid in enumerate(ids):
        if i > 0:
            page.get_by_role("button", name="Próximo").click()
        expect(page.get_by_test_id(f"slide-{sid}")).to_be_visible()
        if sid == "favoriteBook":
            break
        path = download(page, f"slide-{sid}")
        im = Image.open(path)
        sizes_ok &= im.size == (1080, 1920)
        extrema = im.convert("L").getextrema()
        sizes_ok &= (extrema[1] - extrema[0]) > 60  # não é uma imagem vazia/lisa
    check(sizes_ok, "os 8 primeiros cartões exportam PNG 1080x1920 com conteúdo")

    # livro favorito: sem escolha, não compartilha
    check(page.get_by_test_id("share-download").is_disabled(), "favorito: compartilhar fica desabilitado até escolher o livro")
    check(page.get_by_text("Escolha um livro para poder compartilhar.").is_visible(), "favorito: mostra a dica de escolha")
    page.screenshot(path=f"{OUT}/tela-favorito-vazio.png")
    page.get_by_role("button", name="Escolher Livro Ciano como favorito").click()
    expect(page.get_by_test_id("hero-book")).to_be_visible()
    check(page.get_by_role("button", name="Escolher Livro Ciano como favorito").get_attribute("aria-pressed") == "true", "favorito: livro marcado como selecionado")
    check(page.get_by_test_id("share-download").is_enabled(), "favorito: compartilhar habilita depois de escolher")
    page.screenshot(path=f"{OUT}/tela-favorito.png")
    fav = download(page, "favorito")
    check(count_near(fav, CYAN) > 200000, "imagem do favorito: capa grande do livro escolhido (>200 mil px)")
    check(count_near(fav, RED) < 500, "imagem do favorito: não mostra outras capas")

    # persistência da escolha
    page.reload()
    page.get_by_test_id("show-results").click()
    for _ in range(8):
        page.get_by_role("button", name="Próximo").click()
    check(page.get_by_role("button", name="Escolher Livro Ciano como favorito").get_attribute("aria-pressed") == "true", "favorito: escolha persiste após recarregar")
    ctx.close()

    # ---------------- B) Web Share nativo (celular) ----------------
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="pt-BR", reduced_motion="reduce", accept_downloads=True)
    seed(ctx, BOOKS[:1])  # um único livro: ele já é o favorito
    ctx.add_init_script(
        """
        window.__shared = null; window.__shareMode = 'ok';
        navigator.canShare = (d) => !!(d && d.files && d.files.length);
        navigator.share = async (d) => {
          if (window.__shareMode === 'abort') throw new DOMException('cancelado', 'AbortError');
          window.__shared = { title: d.title, text: d.text, files: d.files.map(f => ({ name: f.name, type: f.type, size: f.size })) };
        };
        """
    )
    page = new_page(ctx)
    open_results(page)
    check(page.get_by_test_id("share-native").is_visible(), "celular: botão 'Compartilhar' (menu nativo) aparece")
    check(page.get_by_test_id("cover-grid").locator("li").count() == 1, "1 livro: a grade mostra 1 capa")
    page.get_by_test_id("share-native").click()
    expect(page.get_by_text("Compartilhado!")).to_be_visible()
    shared = page.evaluate("window.__shared")
    check(bool(shared) and shared["files"][0]["type"] == "image/png" and shared["files"][0]["size"] > 5000, "Web Share recebeu um arquivo PNG")
    check(bool(shared) and shared["files"][0]["name"] == f"meu-ano-em-livros-{YEAR}-total.png", f"nome do arquivo: {shared['files'][0]['name'] if shared else None}")

    page.evaluate("window.__shareMode = 'abort'")
    page.get_by_test_id("share-native").click()
    page.wait_for_timeout(600)
    check(not page.get_by_text("Compartilhado!").is_visible() and not page.get_by_text("Imagem salva").is_visible(), "cancelar o menu de compartilhar não mostra mensagem nem baixa arquivo")

    for _ in range(8):
        page.get_by_role("button", name="Próximo").click()
    check(page.get_by_test_id("hero-book").is_visible(), "1 livro: o favorito já vem escolhido automaticamente")
    check(page.get_by_test_id("share-native").is_enabled(), "1 livro: favorito compartilhável sem precisar escolher")
    ctx.close()

    # ---------------- C) muitos livros: "+N" ----------------
    many = [make_book(i, f"Livro {i}", f"https://covers.openlibrary.org/b/id/{i + 10}-M.jpg", f"{YEAR}-0{(i % 9) + 1}-10") for i in range(1, 56)]
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="pt-BR", reduced_motion="reduce", accept_downloads=True)
    seed(ctx, many)
    page = new_page(ctx)
    open_results(page)
    tiles = page.get_by_test_id("cover-grid").locator("li").count()
    check(tiles == 48, f"55 livros: a grade limita a 48 tiles ({tiles})")
    check(page.get_by_text("+8", exact=True).count() >= 1, "55 livros: último tile mostra '+8'")
    check(page.get_by_test_id("total-books").inner_text() == "55", "55 livros: total = 55")
    page.screenshot(path=f"{OUT}/tela-total-55.png", full_page=True)
    many_img = download(page, "total-55")
    check(Image.open(many_img).size == (1080, 1920), "55 livros: imagem continua 1080x1920")
    check(count_near(many_img, (120, 160, 40)) > 100000, "55 livros: as capas aparecem na imagem")
    ctx.close()
    server.shutdown()

    check(len(console_errors) == 0, f"sem erros de JavaScript no console {console_errors[:3] if console_errors else ''}")
    browser.close()

print()
if problems:
    print(f"{len(problems)} verificação(ões) falharam:")
    for x in problems:
        print(" -", x)
    sys.exit(1)
print("Todas as verificações passaram.")
