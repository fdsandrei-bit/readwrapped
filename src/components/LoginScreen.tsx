import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

interface Props {
  db: SupabaseClient;
  onGuest: () => void;
}

const COOLDOWN_S = 60;

function friendly(err: { message?: string; status?: number; code?: string }): string {
  if (err.status === 429 || err.code === 'over_email_send_rate_limit') return 'Muitos pedidos em pouco tempo. Espere um minuto e tente de novo.';
  if (err.code === 'otp_expired' || /expired|invalid/i.test(err.message ?? '')) return 'Código inválido ou expirado. Confira o e-mail ou peça um novo código.';
  return 'Não foi possível concluir agora. Verifique a conexão e tente de novo.';
}

export function LoginScreen({ db, onGuest }: Props) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError('Informe um e-mail válido.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await db.auth.signInWithOtp({
      email: clean,
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + window.location.pathname },
    });
    setBusy(false);
    if (err) {
      setError(friendly(err));
      return;
    }
    setEmail(clean);
    setStep('code');
    setCooldown(COOLDOWN_S);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) {
      setError('O código tem só números (6 a 10 dígitos).');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await db.auth.verifyOtp({ email, token, type: 'email' });
    setBusy(false);
    if (err) setError(friendly(err));
    // Em caso de sucesso o App recebe a sessão por onAuthStateChange e troca de tela.
  }

  return (
    <section className="screen profile" aria-labelledby="login-title">
      <div className="hero">
        <p className="eyebrow">Meu Ano em Livros</p>
        <h1 id="login-title">Entrar</h1>
        <p className="lead">Entre com o seu e-mail para guardar seus livros na nuvem e abrir em qualquer aparelho. Sem senha: enviamos um e-mail com o acesso.</p>
      </div>

      {step === 'email' ? (
        <form className="card form" onSubmit={sendCode} noValidate>
          <label className="field">
            <span>Seu e-mail</span>
            <input type="email" name="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error} />
          </label>
          {error && (
            <small className="error" role="alert">
              {error}
            </small>
          )}
          <div className="actions">
            <button type="submit" className="btn primary big" disabled={busy}>
              {busy ? 'Enviando…' : 'Receber código'}
            </button>
          </div>
        </form>
      ) : (
        <form className="card form" onSubmit={verify} noValidate>
          <p className="muted" role="status">
            Enviamos um e-mail para <strong>{email}</strong> (confira também o spam). Abra-o <strong>neste mesmo aparelho</strong> e clique no link para entrar.
            Se o e-mail trouxer um código, digite-o abaixo.
          </p>
          <label className="field">
            <span>Código do e-mail</span>
            <input type="text" name="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} aria-invalid={!!error} />
          </label>
          {error && (
            <small className="error" role="alert">
              {error}
            </small>
          )}
          <div className="actions">
            <button type="submit" className="btn primary big" disabled={busy}>
              {busy ? 'Entrando…' : 'Entrar'}
            </button>
            <button type="button" className="btn ghost" disabled={busy || cooldown > 0} onClick={() => sendCode()}>
              {cooldown > 0 ? `Reenviar em ${cooldown}s` : 'Reenviar código'}
            </button>
            <button
              type="button"
              className="link"
              onClick={() => {
                setStep('email');
                setCode('');
                setError(null);
              }}
            >
              Usar outro e-mail
            </button>
          </div>
        </form>
      )}

      <p className="muted small">
        Guardamos apenas seu e-mail, nome, idade, país e os livros que você registrar. Você pode excluir tudo, inclusive a conta, quando quiser.
      </p>
      <button type="button" className="link" onClick={onGuest}>
        Continuar sem conta (os dados ficam só neste navegador)
      </button>
    </section>
  );
}
