import { t } from '../../shared/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { formatBytes, middleTruncate } from '../../shared/format';
import type { OrganizeSuggestion } from '../../shared/types';
import { useDialogBehavior } from '../hooks/useDialogBehavior';

interface OrganizeModalProps {
  folderPath: string;
  suggestions: OrganizeSuggestion[];
  busy: boolean;
  onConfirm: (selected: OrganizeSuggestion[]) => void;
  onClose: () => void;
}

const GroupCheckbox: React.FC<{
  checked: boolean;
  indeterminate: boolean;
  disabled: boolean;
  label: string;
  onChange: () => void;
}> = ({ checked, indeterminate, disabled, label, onChange }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={onChange}
    />
  );
};

export const OrganizeModal: React.FC<OrganizeModalProps> = ({
  folderPath,
  suggestions,
  busy,
  onConfirm,
  onClose,
}) => {
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(
    () => new Set(suggestions.map((s) => s.sourcePath)),
  );
  const grouped = suggestions.reduce<Record<string, OrganizeSuggestion[]>>((acc, item) => {
    acc[item.targetFolderName] = acc[item.targetFolderName] || [];
    acc[item.targetFolderName].push(item);
    return acc;
  }, {});
  const dialogRef = useDialogBehavior<HTMLDivElement>(onClose, busy);
  const selected = suggestions.filter((s) => selectedPaths.has(s.sourcePath));

  const toggleItem = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleGroup = (items: OrganizeSuggestion[], include: boolean) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const item of items) {
        if (include) next.add(item.sourcePath);
        else next.delete(item.sourcePath);
      }
      return next;
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="organize-title">
      <div ref={dialogRef} tabIndex={-1} className="modal-card">
        <div className="modal-header">
          <h2 id="organize-title" className="modal-title">{t("Pratinjau rapikan folder")}{" "}</h2>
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

        <div className="meta mono" style={{ wordBreak: 'break-all' }}>
          {folderPath}
        </div>

        {suggestions.length === 0 ? (
          <div className="state-panel">
            <strong style={{ color: 'var(--text-strong)' }}>{t("Folder ini sudah rapi")}</strong>
            <span className="meta">{t("Tidak ada file lepas di tingkat utama folder yang perlu dipindahkan ke subfolder kategori.")}{" "}</span>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div className="meta">
                <strong style={{ color: 'var(--text-strong)' }}>{t`${suggestions.length} saran`}</strong>{' '}
                {t('· pilih file yang ingin dipindahkan:')}
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || selected.length === suggestions.length}
                  onClick={() => setSelectedPaths(new Set(suggestions.map((s) => s.sourcePath)))}
                >{t("Pilih semua")}{" "}</button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || selected.length === 0}
                  onClick={() => setSelectedPaths(new Set())}
                >{t("Kosongkan")}{" "}</button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {Object.entries(grouped).map(([targetFolder, items]) => {
                const total = items.reduce((sum, i) => sum + i.size, 0);
                const allInGroup = items.every((i) => selectedPaths.has(i.sourcePath));
                const someInGroup = items.some((i) => selectedPaths.has(i.sourcePath));
                return (
                  <div
                    key={targetFolder}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--line)',
                      background: 'var(--surface-deep)',
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', cursor: 'pointer' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <GroupCheckbox
                          checked={allInGroup}
                          indeterminate={someInGroup && !allInGroup}
                          disabled={busy}
                          label={t`Pilih semua saran ke /${targetFolder}`}
                          onChange={() => toggleGroup(items, !allInGroup)}
                        />
                        <strong style={{ color: 'var(--text-strong)', fontSize: 'var(--text-sm)' }}>
                          /{targetFolder}
                        </strong>
                      </span>
                      <span className="meta num">
                        {t`${items.length} file`} · {formatBytes(total)}
                      </span>
                    </label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '8px' }}>
                      {items.map((item) => (
                        <label
                          key={item.sourcePath}
                          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 0', cursor: 'pointer' }}
                        >
                          <input
                            type="checkbox"
                            checked={selectedPaths.has(item.sourcePath)}
                            disabled={busy}
                            onChange={() => toggleItem(item.sourcePath)}
                          />
                          <span
                            title={item.fileName}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              color: 'var(--text)',
                              fontSize: 'var(--text-xs)',
                            }}
                          >
                            {middleTruncate(item.fileName, 44)}
                          </span>
                          <span className="meta num">{formatBytes(item.size)}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>{t("Batal")}{" "}</button>
          {suggestions.length > 0 && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onConfirm(selected)}
              disabled={busy || selected.length === 0}
            >
              {busy ? t("Merapikan...") : t`Rapikan ${selected.length} file`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
