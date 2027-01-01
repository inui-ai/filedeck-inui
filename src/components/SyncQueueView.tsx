import { localizeMessage, t } from '../../shared/i18n';
import React from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimestamp, middleTruncate } from '../../shared/format';
import type { SyncTask } from '../../shared/types';

interface SyncQueueViewProps {
  tasks: SyncTask[];
  onRetry: (taskId: string) => void;
  onCancel: (taskId: string) => void;
  onClearFinished: () => void;
}

export const SyncQueueView: React.FC<SyncQueueViewProps> = ({
  tasks,
  onRetry,
  onCancel,
  onClearFinished,
}) => {
  if (tasks.length === 0) {
    return (
      <div className="state-panel">
        <strong style={{ color: 'var(--text-strong)' }}>{t("Belum ada aktivitas sinkronisasi")}</strong>
        <span className="meta">
          {t('Pilih file atau folder di folder komputer lalu klik Unggah ke Drive, atau klik Sinkronkan ke Drive di bagian atas.')}
        </span>
      </div>
    );
  }

  const activeCount = tasks.filter((t) => t.status === 'queued' || t.status === 'running').length;
  const finishedCount = tasks.length - activeCount;

  return (
    <div className="workspace-card">
      <div className="workspace-head">
        <div className="workspace-title-group">
          <h2 className="workspace-title">{t("Antrean Sinkronisasi")}</h2>
          <span className="lime-pill num">
            {activeCount > 0 ? t`${activeCount} aktif` : t`${tasks.length} riwayat`}
          </span>
        </div>

        {finishedCount > 0 && (
          <button type="button" className="btn" onClick={onClearFinished}>
            <Trash2 size={14} strokeWidth={1.5} />
            <span>{t("Bersihkan riwayat selesai")}</span>
          </button>
        )}
      </div>

      <div className="table-shell">
        <div className="table-scroll">
          <table className="file-table">
            <thead>
              <tr>
                <th>{t("Berkas")}</th>
                <th>{t("Arah")}</th>
                <th>{t("Progres")}</th>
                <th>{t("Waktu")}</th>
                <th>{t("Status")}</th>
                <th style={{ width: '90px', textAlign: 'right' }}>{t("Aksi")}</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={task.id}>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <span style={{ color: 'var(--text-strong)', fontWeight: 500 }}>
                        {middleTruncate(task.fileName, 40)}
                      </span>
                      <span className="meta mono" style={{ fontSize: '12px' }}>
                        {task.localPath}
                      </span>
                      {task.error && (
                        <span
                          className="meta"
                          style={{
                            color:
                              task.status === 'failed' ? 'var(--critical)' : 'var(--text-muted)',
                          }}
                        >
                          {localizeMessage(task.error)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <span className="status-tag">
                      {task.direction === 'upload' ? (
                        <>
                          <ArrowUp size={13} strokeWidth={1.5} />
                          <span>{t("Unggah ke Drive")}</span>
                        </>
                      ) : (
                        <>
                          <ArrowDown size={13} strokeWidth={1.5} />
                          <span>{t("Unduh ke Lokal")}</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td className="num" style={{ minWidth: '140px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div className="stacked-bar" style={{ height: '6px', flex: 1 }}>
                        <div
                          className="stacked-seg"
                          style={{
                            width: `${task.progress}%`,
                            background:
                              task.status === 'failed'
                                ? 'var(--critical)'
                                : task.status === 'cancelled'
                                  ? 'var(--text-muted)'
                                  : 'var(--accent)',
                          }}
                        />
                      </div>
                      <span className="meta num">{task.progress}%</span>
                    </div>
                  </td>
                  <td className="mono meta">{formatTimestamp(task.createdAt)}</td>
                  <td>
                    <span className="status-tag">
                      {task.status === 'completed' && (
                        <>
                          <CheckCircle2 size={14} strokeWidth={1.5} style={{ color: 'var(--good)' }} />
                          <span>{t("Selesai")}</span>
                        </>
                      )}
                      {task.status === 'failed' && (
                        <>
                          <AlertCircle size={14} strokeWidth={1.5} style={{ color: 'var(--critical)' }} />
                          <span title={task.error ? localizeMessage(task.error) : undefined}>{t("Gagal")}</span>
                        </>
                      )}
                      {task.status === 'cancelled' && (
                        <>
                          <X size={14} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                          <span>{t("Dibatalkan")}</span>
                        </>
                      )}
                      {(task.status === 'running' || task.status === 'queued') && (
                        <>
                          <Clock size={14} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                          <span>{task.status === 'running' ? t("Berjalan") : t('Antre')}</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions" style={{ opacity: 1 }}>
                      {(task.status === 'failed' || task.status === 'cancelled') && (
                        <button
                          type="button"
                          className="icon-btn"
                          title={t("Ulangi tugas")}
                          aria-label={t`Ulangi ${task.fileName}`}
                          onClick={() => onRetry(task.id)}
                        >
                          <RefreshCw size={14} strokeWidth={1.5} />
                        </button>
                      )}
                      {(task.status === 'queued' || task.status === 'running') && (
                        <button
                          type="button"
                          className="icon-btn"
                          title={t("Batalkan tugas")}
                          aria-label={t`Batalkan ${task.fileName}`}
                          onClick={() => onCancel(task.id)}
                        >
                          <X size={14} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
