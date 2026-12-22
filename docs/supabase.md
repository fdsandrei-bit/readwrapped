# Configurar o Supabase (login por e-mail + dados na nuvem)

Sem estas variáveis o app funciona em **modo local** (tudo no `localStorage`), como antes.

## 1. Criar o projeto
1. Em supabase.com, crie um projeto gratuito.
2. **SQL Editor** → abra o arquivo `supabase/migrations/0001_init.sql` no GitHub, copie **todo o conteúdo do arquivo**
   (não o nome dele) e cole no editor; clique em Run. Cria as tabelas, a RLS e a função de excluir conta.
3. **Project Settings → API**: copie a **Project URL** e a **anon public key**.
   Nunca use a `service_role key` no app nem a commite.

## 2. E-mail: link (sem SMTP) ou código (com SMTP)
**Atenção:** em projetos novos do plano gratuito, o Supabase **não deixa editar os modelos de e-mail** enquanto não houver SMTP próprio
(aparece um aviso pedindo para configurar o SMTP). Há dois caminhos:

- **Sem SMTP (testes):** não mexa nos modelos. O e-mail padrão traz só um **link**; a pessoa clica nele, no mesmo aparelho, e entra.
  O app já funciona assim. O link volta para o endereço do app, que precisa estar em *Site URL / Redirect URLs* (passo 3).
  O envio padrão só entrega para e-mails da equipe do projeto e tem limite baixo.
- **Com SMTP (produção):** configure o SMTP (passo 4); aí o modelo pode ser editado e o e-mail passa a trazer também o código,
  que o app aceita. O texto abaixo vale só para este caminho.

O app aceita **link e código** (`signInWithOtp` + `verifyOtp`). Para o código aparecer no e-mail, edite o modelo um **código numérico** (`signInWithOtp` + `verifyOtp`). O modelo padrão de e-mail só traz o link, então:
**Authentication → Emails → Templates → Magic Link** (requer SMTP próprio) e inclua o código no texto:

```html
<h2>Seu código de acesso</h2>
<p>Digite no app: <strong>{{ .Token }}</strong></p>
<p>Ou <a href="{{ .ConfirmationURL }}">clique aqui para entrar</a>.</p>
```

O tamanho do código (6 a 10 dígitos) é configurável em Authentication → Providers → Email; o app aceita de 6 a 10.
Para novos cadastros, o modelo usado é o **Confirm signup**: ajuste-o do mesmo jeito.

## 3. URLs permitidas
**Authentication → URL Configuration**: em *Site URL* e *Redirect URLs* coloque o endereço do site publicado
(e `http://localhost:5173` para desenvolvimento). Isso vale para o link do e-mail.

## 4. SMTP próprio (antes de abrir ao público)
O envio padrão do Supabase tem limite baixo de e-mails por hora e serve só para testes.
Configure um SMTP (Resend, Brevo, SES…) em Authentication → SMTP Settings.

## 5. Variáveis do app
```bash
cp .env.example .env.local   # preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm run dev
```
Para publicar, defina as mesmas duas variáveis no serviço de hospedagem / GitHub Actions
(Settings → Secrets and variables → Actions). Elas ficam embutidas no build; por serem públicas, não é segredo,
e quem protege os dados é a RLS.

## Como os dados são tratados
- `profiles`, `books` e `favorites` têm RLS: cada pessoa só lê e escreve as próprias linhas; `anon` não acessa nada.
- O `localStorage` continua sendo a cópia de trabalho; cada mudança também é enviada ao Supabase (fila em ordem; se falhar,
  o app avisa e o próximo envio manda o estado completo).
- **Primeiro login** neste aparelho: a nuvem manda; livros que só existem aqui (mesmo título + data de término diferentes dos da nuvem)
  são somados e enviados. Quem usava sem conta não perde nada.
- **Sair** apaga os dados do aparelho (útil em computador compartilhado); a nuvem permanece.
- **Excluir conta** chama `delete_my_account()`, que apaga o usuário e, em cascata, tudo dele (LGPD).

## Checklist de teste com o projeto real
- [ ] Pedir o acesso → chega o e-mail → clicar no link (ou digitar o código, se o modelo tiver) → entrar.
- [ ] Criar perfil, adicionar livro, abrir em outro navegador/aparelho: os dados aparecem.
- [ ] Remover livro e escolher favorito: refletem no outro aparelho após recarregar.
- [ ] Tentar ler dados de outro usuário (com outra conta): deve voltar vazio.
- [ ] Excluir conta: some do painel Authentication → Users.
