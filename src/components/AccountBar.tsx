export type SyncState = 'idle' | 'saving' | 'saved' | 'error';

interface Props {
  email: string | null; // null = modo sem conta
  sync: SyncState;
  onSignOut: () => void;
  onDeleteAccount: () => void;
  onLogin: () => void;
}

const LABEL: Record<SyncState, string> = {
  idle: '',
  saving: 'Salvando…',
  saved: 'Salvo na nuvem',
  error: 'Não foi possível salvar na nuvem. Tentamos de novo na próxima alteração.',
};

export function AccountBar({ email, sync, onSignOut, onDeleteAccount, onLogin }: Props) {
  if (!email) {
    return (
      <div className="account-bar" data-testid="account-bar">
        <span className="muted small">Modo sem conta: os dados ficam só neste navegador.</span>
        <button type="button" className="link small" onClick={onLogin}>
          Entrar para salvar na nuvem
        </button>
      </div>
    );
  }
  return (
    <div className="account-bar" data-testid="account-bar">
      <span className="muted small">
        {email}
        {LABEL[sync] && (
          <>
            {' · '}
            <span role="status" data-testid="sync-status" className={sync === 'error' ? 'error' : undefined}>
              {LABEL[sync]}
            </span>
          </>
        )}
      </span>
      <span className="account-actions">
        <button type="button" className="link small" onClick={onSignOut}>
          Sair
        </button>
        <button type="button" className="link small danger" onClick={onDeleteAccount}>
          Excluir conta
        </button>
      </span>
    </div>
  );
}
