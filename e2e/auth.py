"""
E2E do login por e-mail + sincronização com o Supabase, com o Supabase SIMULADO (auth + REST em memória).
Uso:
  VITE_SUPABASE_URL=https://test.supabase.co VITE_SUPABASE_ANON_KEY=anon npx vite build --outDir dist-sb
  npx vite preview --outDir dist-sb --port 4174 &
  BASE_URL=http://localhost:4174/ python3 -I e2e/auth.py
"""
import base64
import json
import os
import re
import sys
import time
from datetime import date
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://localhost:4174/")
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
SB = "https://test.supabase.co"
YEAR = date.today().year
EMAIL = "ana@example.com"
CODE = "123456"
problems = []


def check(cond, label):
    print(("PASS  " if cond else "FAIL  ") + label)
    if not cond:
        problems.append(label)


def b64(d):
    return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")


def fake_session(email):
    exp = int(time.time()) + 3600
    jwt = f"{b64({'alg': 'HS256', 'typ': 'JWT'})}.{b64({'sub': 'user-1', 'exp': exp, 'role': 'authenticated', 'email': email})}.sig"
    user = {"id": "user-1", "aud": "authenticated", "role": "authenticated", "email": email, "app_metadata": {}, "user_metadata": {}, "created_at": "2026-01-01T00:00:00Z"}
    return {"access_token": jwt, "token_type": "bearer", "expires_in": 3600, "expires_at": exp, "refresh_token": "refresh", "user": user}


class FakeSupabase:
    """Banco em memória compartilhado entre contextos (= vários aparelhos)."""

    def __init__(self):
        self.profile = None
        self.books = {}
        self.favorites = {}
        self.otp_requests = []
        self.deleted_account = False
        self.log = []

    def handler(self, route, request):
        cors = {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
            "access-control-expose-headers": "*",
        }

        def send(status=200, body=None):
            route.fulfill(status=status, headers=cors, content_type="application/json", body=json.dumps(body if body is not None else {}))

        if request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        u = urlparse(request.url)
        path, q, m = u.path, parse_qs(u.query), request.method
        self.log.append(f"{m} {path}?{u.query}")
        body = request.post_data_json if request.post_data else None

        if path == "/auth/v1/otp":
            self.otp_requests.append(body["email"])
            return send(200, {})
        if path == "/auth/v1/verify":
            if body.get("token") != CODE:
                return send(403, {"code": 403, "error_code": "otp_expired", "msg": "Token has expired or is invalid"})
            return send(200, fake_session(body["email"]))
        if path == "/auth/v1/logout":
            return send(204, None)
        if path == "/auth/v1/user":
            return send(200, fake_session(EMAIL)["user"])
        if path == "/rest/v1/rpc/delete_my_account":
            self.deleted_account = True
            self.profile, self.books, self.favorites = None, {}, {}
            return send(204, None)

        if path == "/rest/v1/profiles":
            if m == "GET":
                if "vnd.pgrst.object" in request.headers.get("accept", ""):
                    return send(200, self.profile) if self.profile else send(406, {"code": "PGRST116", "message": "no rows", "details": "0 rows"})
                return send(200, [self.profile] if self.profile else [])
            if m == "POST":
                self.profile = body if isinstance(body, dict) else body[0]
                return send(201, None)
            if m == "DELETE":
                self.profile = None
                return send(204, None)
        if path == "/rest/v1/books":
            if m == "GET":
                rows = sorted(self.books.values(), key=lambda r: r["finish_date"])
                return send(200, rows)
            if m == "POST":
                for r in body if isinstance(body, list) else [body]:
                    self.books[r["id"]] = r
                return send(201, None)
            if m == "DELETE":
                keep = None
                if "id" in q:
                    keep = set(re.findall(r'"([^"]*)"', q["id"][0]))
                for bid in list(self.books):
                    if keep is None or bid not in keep:
                        del self.books[bid]
                        self.favorites = {y: b for y, b in self.favorites.items() if b != bid}
                return send(204, None)
        if path == "/rest/v1/favorites":
            if m == "GET":
                return send(200, [{"year": int(y), "book_id": b} for y, b in self.favorites.items()])
            if m == "POST":
                r = body if isinstance(body, dict) else body[0]
                self.favorites[str(r["year"])] = r["book_id"]
                return send(201, None)
            if m == "DELETE":
                if "year" in q:
                    self.favorites.pop(q["year"][0].replace("eq.", ""), None)
                else:
                    self.favorites = {}
                return send(204, None)
        return send(404, {"message": f"não simulado: {m} {path}"})


def book(i, title, finish):
    return {"id": f"b{i}", "workKey": None, "editionKey": None, "isbn13": None, "title": title, "author": "Autor", "publisher": "Editora",
            "publishYear": 2020, "language": "por", "coverUrl": None, "pages": 200 + i, "pagesSource": "manual", "category": "Romance",
            "startDate": None, "finishDate": finish, "source": "manual"}


LOCAL_PROFILE = {"name": "Ana", "age": 30, "countryCode": "BR", "createdAt": "2026-01-01T00:00:00.000Z"}
LOCAL_BOOKS = [book(1, "Livro Um", f"{YEAR}-01-10"), book(2, "Livro Dois", f"{YEAR}-02-10")]


def new_ctx(browser, fake, seed_local=False, errors=None):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    ctx.route(re.compile(r"https://test\.supabase\.co/.*"), fake.handler)
    # não deixa nenhuma chamada sair para a internet
    ctx.route(re.compile(r"https://(openlibrary|covers\.openlibrary|brasilapi)\..*"), lambda r: r.fulfill(status=404, body="{}"))
    if seed_local:
        # só semeia na primeira carga (o addInitScript roda em toda navegação)
        ctx.add_init_script(
            "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');"
            f"localStorage.setItem('mael:v1:profile',{json.dumps(json.dumps(LOCAL_PROFILE))});"
            f"localStorage.setItem('mael:v1:books',{json.dumps(json.dumps(LOCAL_BOOKS))});"
            "localStorage.setItem('mael:v1:guest','1');}"
        )
    page = ctx.new_page()
    if errors is not None:
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
    return ctx, page


def login(page, code=CODE):
    page.get_by_label("Seu e-mail").fill(EMAIL)
    page.get_by_role("button", name="Receber código").click()
    page.get_by_label("Código do e-mail").fill(code)
    page.get_by_role("button", name="Entrar", exact=True).click()


def wait_saved(page):
    page.wait_for_function("document.querySelector('[data-testid=sync-status]')?.textContent.includes('Salvo na nuvem')", timeout=8000)


def main():
    fake = FakeSupabase()
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox"])

        # ---------- A) quem já usava sem conta entra e os dados sobem ----------
        ctx, page = new_ctx(browser, fake, seed_local=True, errors=errors)
        page.goto(BASE)
        page.wait_for_selector("[data-testid=account-bar]")
        check("Modo sem conta" in page.inner_text("[data-testid=account-bar]"), "A: convidado vê o aviso de modo sem conta")
        check(page.get_by_text("Livro Um").count() > 0, "A: convidado enxerga os livros locais")
        page.get_by_role("button", name="Entrar para salvar na nuvem").click()
        login(page, code="000000")
        page.wait_for_selector("[role=alert]")
        check("inválido" in page.inner_text("[role=alert]"), "A: código errado mostra erro em português")
        page.get_by_label("Código do e-mail").fill(CODE)
        page.get_by_role("button", name="Entrar", exact=True).click()
        wait_saved(page)
        check(fake.otp_requests == [EMAIL], f"A: código pedido para o e-mail certo ({fake.otp_requests})")
        check(fake.profile is not None and fake.profile["name"] == "Ana" and fake.profile["country_code"] == "BR", "A: perfil local foi enviado à nuvem")
        check(sorted(fake.books) == ["b1", "b2"], f"A: os 2 livros locais foram enviados ({sorted(fake.books)})")
        check(fake.books["b1"]["finish_date"] == f"{YEAR}-01-10" and fake.books["b1"]["data"]["title"] == "Livro Um", "A: linha do livro tem data e JSON")
        check(EMAIL in page.inner_text("[data-testid=account-bar]"), "A: barra mostra o e-mail logado")
        check(page.get_by_text("Livro Dois").count() > 0, "A: biblioteca continua com os livros")

        # ---------- B) remover livro sincroniza ----------
        page.once("dialog", lambda d: d.accept())
        page.get_by_role("button", name="Remover Livro Dois").click()
        wait_saved(page)
        page.wait_for_timeout(300)
        check(sorted(fake.books) == ["b1"], f"B: remover apaga na nuvem ({sorted(fake.books)})")

        # ---------- C) outro aparelho: entra e vê tudo, escolhe favorito ----------
        # primeiro adiciona de novo um 2o livro direto no banco, como se tivesse sido feito em outro aparelho
        fake.books["b3"] = {"user_id": "user-1", "id": "b3", "finish_date": f"{YEAR}-03-05", "data": book(3, "Livro Tres", f"{YEAR}-03-05")}
        ctx2, page2 = new_ctx(browser, fake, errors=errors)
        page2.goto(BASE)
        check(page2.get_by_label("Seu e-mail").count() == 1, "C: aparelho novo mostra o login")
        login(page2)
        page2.wait_for_selector("text=Livro Tres")
        check(page2.get_by_text("Livro Um").count() > 0 and page2.get_by_text("Livro Tres").count() > 0, "C: aparelho novo carrega os livros da nuvem")
        check(page2.get_by_label("Seu e-mail").count() == 0, "C: depois do login sai da tela de login")
        page2.get_by_role("button", name=re.compile("Ver meus resultados")).first.click()
        # vai até o último cartão
        for _ in range(8):
            if page2.get_by_label("Escolha seu livro favorito").count():
                break
            page2.get_by_role("button", name=re.compile("Próximo|Avançar|Seguinte", re.I)).first.click()
        page2.get_by_role("button", name="Escolher Livro Tres como favorito").click()
        wait_saved(page2)
        page2.wait_for_timeout(300)
        check(fake.favorites.get(str(YEAR)) == "b3", f"C: favorito foi salvo na nuvem ({fake.favorites})")
        page2.get_by_role("button", name=re.compile("Voltar aos meus livros")).click()

        # ---------- D) recarregar mantém a sessão; sair limpa o aparelho ----------
        page2.reload()
        page2.wait_for_selector("[data-testid=account-bar]")
        check(EMAIL in page2.inner_text("[data-testid=account-bar]"), "D: recarregar mantém a sessão")
        page2.get_by_role("button", name="Sair").click()
        page2.wait_for_selector("text=Receber código")
        check(page2.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('mael:v1:')&&!k.includes('cache')).length") == 0, "D: sair apaga os dados locais do aparelho")
        check(len(fake.books) == 2, "D: sair não apaga nada na nuvem")

        # ---------- E) excluir conta ----------
        login(page2)
        page2.wait_for_selector("[data-testid=account-bar]")
        page2.once("dialog", lambda d: d.accept())
        page2.get_by_role("button", name="Excluir conta").click()
        page2.wait_for_selector("text=Receber código")
        check(fake.deleted_account and not fake.books and fake.profile is None, "E: conta excluída apaga tudo na nuvem")

        # ---------- F) continuar sem conta ----------
        ctx3, page3 = new_ctx(browser, fake, errors=errors)
        page3.goto(BASE)
        page3.get_by_role("button", name=re.compile("Continuar sem conta")).click()
        page3.wait_for_selector("text=Vamos começar")
        check("Modo sem conta" in page3.inner_text("[data-testid=account-bar]"), "F: dá para usar sem conta")
        page3.reload()
        page3.wait_for_selector("text=Vamos começar")
        check(page3.get_by_label("Seu e-mail").count() == 0, "F: a escolha de usar sem conta é lembrada")

        # ---------- G) rede fora: segue com a cópia local e avisa ----------
        ctx4, page4 = new_ctx(browser, fake, seed_local=True)
        page4.goto(BASE)
        page4.get_by_role("button", name="Entrar para salvar na nuvem").click()
        login(page4)
        page4.wait_for_selector("[data-testid=account-bar]")
        ctx4.unroute(re.compile(r"https://test\.supabase\.co/.*"))
        ctx4.route(re.compile(r"https://test\.supabase\.co/rest/.*"), lambda r: r.abort())
        page4.once("dialog", lambda d: d.accept())
        page4.get_by_role("button", name=re.compile("Remover")).first.click()
        page4.wait_for_function("document.querySelector('[data-testid=sync-status]')?.textContent.includes('Não foi possível')", timeout=8000)
        check(True, "G: falha de rede mostra aviso de que não salvou")
        check(page4.get_by_text("Livro", exact=False).count() >= 1, "G: o app continua usável com a cópia local")

        browser.close()

    check(not errors, f"sem erros de JavaScript ({errors[:2]})")
    if problems:
        print(f"\n{len(problems)} verificação(ões) falharam:")
        for x in problems:
            print(" -", x)
        sys.exit(1)
    print("\nTodas as verificações passaram.")


main()
