import { localizeMessage, t } from '../../shared/i18n';
import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { DriveAuthStatus } from '../../shared/types';
import { useDialogBehavior } from '../hooks/useDialogBehavior';
import { ExternalLink } from './ExternalLink';

interface DriveSettingsModalProps {
  authStatus: DriveAuthStatus;
  onSaveCredentials: (clientId: string, clientSecret: string) => Promise<void>;
  onConnect: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onClose: () => void;
}

export const DriveSettingsModal: React.FC<DriveSettingsModalProps> = ({
  authStatus,
  onSaveCredentials,
  onConnect,
  onDisconnect,
  onClose,
}) => {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const dialogRef = useDialogBehavior<HTMLDivElement>(onClose, busy);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await onSaveCredentials(clientId, clientSecret);
      setFeedback(t("Kredensial disimpan terenkripsi. Klik \"Hubungkan Google Drive\" untuk login."));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t("Gagal menyimpan kredensial."));
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    setBusy(true);
    setFeedback(t("Menyimpan kredensial dan membuka login Google di browser..."));
    try {
      if (clientId.trim() && clientSecret.trim()) {
        await onSaveCredentials(clientId, clientSecret);
      }
      await onConnect();
      setFeedback(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t("Gagal menghubungkan Google Drive."));
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await onDisconnect();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t("Gagal memutuskan koneksi Google Drive."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="drive-settings-title">
      <div ref={dialogRef} tabIndex={-1} className="modal-card">
        <div className="modal-header">
          <h2 id="drive-settings-title" className="modal-title">{t("Koneksi Google Drive (OAuth 2.0)")}{" "}</h2>
          <button
            type="button"
            className="icon-btn"
            disabled={busy}
            onClick={onClose}
            aria-label={t("Tutup pengaturan")}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="drive-status-card">
          <div className="status-inline">
            <span
              className={`status-dot${
                authStatus.connected ? ' connected' : authStatus.error ? ' error' : ''
              }`}
            />
            <strong>
              {authStatus.connected
                ? t`Terhubung sebagai ${authStatus.displayName || authStatus.email}`
                : t("Belum terhubung ke akun Google")}
            </strong>
          </div>
          {authStatus.email && <div className="meta">{authStatus.email}</div>}
          {authStatus.error && (
            <div style={{ color: 'var(--critical)', fontSize: 'var(--text-xs)' }}>
              {localizeMessage(authStatus.error)}
            </div>
          )}
        </div>

        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', lineHeight: 1.55 }}>
          <strong style={{ color: 'var(--text-strong)' }}>{t("Cara cepat membuat OAuth Desktop:")}</strong>
          <ol style={{ margin: '6px 0 0', paddingLeft: '18px' }}>
            <li>{t("Buka")}{" "}<ExternalLink href="https://console.cloud.google.com/">Google Cloud Console</ExternalLink>{' '}
              → APIs &amp; Services → Enable{' '}
              <ExternalLink href="https://console.cloud.google.com/apis/library/drive.googleapis.com">
                Google Drive API
              </ExternalLink>
              .
            </li>
            <li>{t("Di menu")}{' '}
              <ExternalLink href="https://console.cloud.google.com/apis/credentials">
                Credentials
              </ExternalLink>{' '}
              → Create Credentials → <strong>OAuth client ID</strong>{" "}{t("→ pilih tipe")}{' '}
              <strong>Desktop app</strong>.
            </li>
            <li>{t("Tempel")}{" "}<code>Client ID</code>{" "}{t("dan")}{" "}<code>Client Secret</code>{" "}{t("di bawah (disimpan terenkripsi dengan Windows DPAPI).")}</li>
          </ol>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="field">
            <label htmlFor="gdrive-client-id">Google OAuth Client ID</label>
            <input
              id="gdrive-client-id"
              data-autofocus
              className="input mono"
              placeholder={authStatus.configured ? t("Sudah tersimpan (isi untuk mengganti)") : '123456-abc.apps.googleusercontent.com'}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="gdrive-client-secret">Google OAuth Client Secret</label>
            <input
              id="gdrive-client-secret"
              type="password"
              className="input mono"
              placeholder={authStatus.configured ? t("Sudah tersimpan (isi untuk mengganti)") : 'GOCSPX-...'}
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
            />
          </div>

          {feedback && (
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-strong)' }}>{localizeMessage(feedback)}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="submit"
                className="btn"
                disabled={busy || !clientId.trim() || !clientSecret.trim()}
              >{t("Simpan kredensial")}{" "}</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || (!authStatus.configured && (!clientId.trim() || !clientSecret.trim()))}
                onClick={handleConnect}
              >
                {busy ? t("Menunggu login...") : authStatus.connected ? t("Hubungkan ulang") : t("Hubungkan Google Drive")}
              </button>
            </div>

            {authStatus.connected && (
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => void handleDisconnect()}
              >{t("Putuskan")}{" "}</button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
