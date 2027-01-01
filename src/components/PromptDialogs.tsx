import { t } from '../../shared/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useDialogBehavior } from '../hooks/useDialogBehavior';

interface TextPromptDialogProps {
  title: string;
  label: string;
  initialValue?: string;
  submitLabel: string;
  onSubmit: (value: string) => Promise<void>;
  onClose: () => void;
}

export const TextPromptDialog: React.FC<TextPromptDialogProps> = ({
  title,
  label,
  initialValue = '',
  submitLabel,
  onSubmit,
  onClose,
}) => {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useDialogBehavior<HTMLDivElement>(onClose, busy);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(value.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Terjadi kesalahan."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="text-prompt-title">
      <div ref={dialogRef} tabIndex={-1} className="modal-card" style={{ width: 'min(420px, 100%)' }}>
        <div className="modal-header">
          <h2 id="text-prompt-title" className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="icon-btn"
            disabled={busy}
            onClick={onClose}
            aria-label={t("Tutup dialog")}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="field">
            <label htmlFor="prompt-input">{label}</label>
            <input
              id="prompt-input"
              ref={inputRef}
              data-autofocus
              className="input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>

          {error && (
            <div role="alert" style={{ fontSize: 'var(--text-xs)', color: 'var(--critical)' }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn" onClick={onClose} disabled={busy}>{t("Batal")}{" "}</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !value.trim()}>
              {busy ? t("Menyimpan...") : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ConfirmTrashDialogProps {
  count: number;
  sampleName?: string;
  busy: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export const ConfirmTrashDialog: React.FC<ConfirmTrashDialogProps> = ({
  count,
  sampleName,
  busy,
  onConfirm,
  onClose,
}) => {
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialogBehavior<HTMLDivElement>(onClose, busy);

  const handleConfirm = async () => {
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Gagal memindahkan item."));
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="trash-title">
      <div ref={dialogRef} tabIndex={-1} className="modal-card" style={{ width: 'min(440px, 100%)' }}>
        <div className="modal-header">
          <h2 id="trash-title" className="modal-title">{t`Pindahkan ${count} item ke Recycle Bin?`}</h2>
          <button
            type="button"
            className="icon-btn"
            disabled={busy}
            onClick={onClose}
            aria-label={t("Tutup dialog")}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="meta" style={{ lineHeight: 1.55 }}>
          {count === 1 && sampleName
            ? t`Item "${sampleName}" akan dipindahkan ke Recycle Bin Windows dan masih dapat dipulihkan dari sana.`
          : t`${count} item terpilih akan dipindahkan ke Recycle Bin Windows dan masih dapat dipulihkan dari sana.`}
        </div>
        <div className="meta">{t('Untuk memulihkan item ini, gunakan Recycle Bin Windows. Penghapusan akan mengosongkan riwayat Undo/Redo FileDeck.')}</div>

        {error && (
          <div role="alert" style={{ fontSize: 'var(--text-xs)', color: 'var(--critical)' }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn" data-autofocus onClick={onClose} disabled={busy}>{t("Batal")}{" "}</button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => void handleConfirm()}
            disabled={busy}
          >
            {busy ? t('Memindahkan...') : t`Hapus ${count} item`}
          </button>
        </div>
      </div>
    </div>
  );
};
