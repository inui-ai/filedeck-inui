import { localizeMessage, t } from '../../shared/i18n';
import React, { useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Pencil,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { formatBytes, formatTimestamp, getPaginationTokens, middleTruncate } from '../../shared/format';
import type { FileEntry } from '../../shared/types';
import { entryStatsTarget, folderStatsKey, type FolderStatsResults } from '../hooks/useFolderStats';
import { folderCountLabel, folderSizeLabel } from './FolderStatsLabel';
import { EntryIcon } from './MaterialIcon';

export type SortField = 'name' | 'size' | 'modifiedAt' | 'syncStatus';
export type SortDir = 'asc' | 'desc';

interface FileTableProps {
  entries: FileEntry[];
  folderStats: FolderStatsResults;
  totalItems: number;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  loading: boolean;
  error: string | null;
  viewMode: 'list' | 'grid';
  density: 'comfortable' | 'compact';
  selectedIds: Set<string>;
  sortField: SortField;
  sortDir: SortDir;
  isDriveSection: boolean;
  driveConnected: boolean;
  driveAuthError?: string;
  hasActiveFilter: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onSortChange: (field: SortField) => void;
  onOpenEntry: (entry: FileEntry) => void;
  onRenameEntry: (entry: FileEntry) => void;
  onUploadEntries: (entries: FileEntry[]) => void;
  onDownloadEntries: (entries: FileEntry[]) => void;
  onTrashEntries: (entries: FileEntry[]) => void;
  onRevealEntry: (entry: FileEntry) => void;
  onRetry: () => void;
  onClearFilter: () => void;
  onOpenDriveSettings: () => void;
}

function renderEntryIcon(entry: FileEntry) {
  return <EntryIcon entry={entry} />;
}

function renderSyncBadge(entry: FileEntry) {
  switch (entry.syncStatus) {
    case 'synced':
      return (
        <span className="status-tag">
          <span className="status-dot connected" />
          <span>{t("Tersinkron")}</span>
        </span>
      );
    case 'modified':
      return (
        <span className="status-tag">
          <span className="status-dot pending" />
          <span>{t("Perlu sync")}</span>
        </span>
      );
    case 'drive_only':
      return (
        <span className="status-tag">
          <Cloud size={13} strokeWidth={1.5} />
          <span>{t('Di Drive')}</span>
        </span>
      );
    case 'error':
      return (
        <span className="status-tag">
          <span className="status-dot error" />
          <span>{t("Gagal")}</span>
        </span>
      );
    default:
      return (
        <span className="status-tag">
          <HardDrive size={13} strokeWidth={1.5} />
          <span>{t("Lokal")}</span>
        </span>
      );
  }
}

export const FileTable: React.FC<FileTableProps> = ({
  entries,
  folderStats,
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  loading,
  error,
  viewMode,
  density,
  selectedIds,
  sortField,
  sortDir,
  isDriveSection,
  driveConnected,
  driveAuthError,
  hasActiveFilter,
  onToggleSelect,
  onToggleSelectAll,
  onSortChange,
  onOpenEntry,
  onRenameEntry,
  onUploadEntries,
  onDownloadEntries,
  onTrashEntries,
  onRevealEntry,
  onRetry,
  onClearFilter,
  onOpenDriveSettings,
}) => {
  const getStats = (entry: FileEntry) => {
    const target = entryStatsTarget(entry);
    return target ? folderStats.get(folderStatsKey(target)) : null;
  };
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safePage * pageSize);
  const pageTokens = getPaginationTokens(safePage, totalPages);
  const allSelected = entries.length > 0 && entries.every((e) => selectedIds.has(e.id));
  const someSelected = entries.some((e) => selectedIds.has(e.id));
  const selectAllRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allSelected;
    }
  }, [someSelected, allSelected]);

  const renderPaginationBar = () => {
    if (totalItems === 0) return null;
    return (
      <div className="pagination-bar">
        <span className="meta num">{t`Menampilkan ${startItem}–${endItem} dari ${totalItems} item`}</span>
        {totalPages > 1 && (
          <nav className="pagination-controls" aria-label={t("Navigasi halaman file")}>
            <button
              type="button"
              className="page-btn"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              aria-label={t("Halaman sebelumnya")}
            >
              <ChevronLeft size={14} strokeWidth={1.6} />
            </button>

            {pageTokens.map((token) =>
              typeof token === 'number' ? (
                <button
                  key={token}
                  type="button"
                  className={`page-btn num${token === safePage ? ' active' : ''}`}
                  aria-current={token === safePage ? 'page' : undefined}
                  onClick={() => onPageChange(token)}
                >
                  {token}
                </button>
              ) : (
                <span key={token} className="page-ellipsis" aria-hidden="true">
                  …
                </span>
              ),
            )}

            <button
              type="button"
              className="page-btn"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              aria-label={t("Halaman berikutnya")}
            >
              <ChevronRight size={14} strokeWidth={1.6} />
            </button>
          </nav>
        )}
      </div>
    );
  };
  if (error) {
    return (
      <div className="state-panel error" role="alert">
        <strong style={{ color: 'var(--text-strong)' }}>{t("Gagal memuat daftar file")}</strong>
        <span className="meta">{localizeMessage(error)}</span>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            {t('Coba lagi')}
          </button>
          {isDriveSection && !driveConnected && (
            <button type="button" className="btn" onClick={onOpenDriveSettings}>{t("Pengaturan Google Drive")}{" "}</button>
          )}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="table-shell" aria-busy="true" aria-label={t("Memuat file")}>
        {Array.from({ length: 7 }).map((_, idx) => (
          <div key={idx} className="skeleton-row">
            <div className="skeleton-bar" style={{ width: '18px' }} />
            <div className="skeleton-bar" style={{ width: `${38 + (idx % 3) * 14}%` }} />
            <div className="skeleton-bar" style={{ width: '12%', marginLeft: 'auto' }} />
          </div>
        ))}
      </div>
    );
  }

  if (isDriveSection && !driveConnected) {
    return (
      <div className={`state-panel${driveAuthError ? ' error' : ''}`} role={driveAuthError ? 'alert' : undefined}>
        <strong style={{ color: 'var(--text-strong)' }}>
          {driveAuthError ? t("Gagal terhubung ke Google Drive") : t("Google Drive belum terhubung")}
        </strong>
        <span className="meta">
          {driveAuthError
            ? localizeMessage(driveAuthError)
            : t("Masukkan Client ID & Client Secret Google OAuth Anda lalu hubungkan akun untuk menjelajah dan menyinkronkan file.")}
        </span>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {driveAuthError && (
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              {t('Coba lagi')}
            </button>
          )}
          <button
            type="button"
            className={driveAuthError ? 'btn' : 'btn btn-primary'}
            onClick={onOpenDriveSettings}
          >
            {driveAuthError ? t("Pengaturan Google Drive") : t("Hubungkan Google Drive")}
          </button>
        </div>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="state-panel">
        <strong style={{ color: 'var(--text-strong)' }}>
          {hasActiveFilter ? t("Tidak ada file yang cocok dengan filter") : t("Folder ini masih kosong")}
        </strong>
        <span className="meta">
          {hasActiveFilter
            ? t("Ubah filter sumber/kategori atau hapus kata kunci pencarian.")
            : t('Tambahkan file, buat folder baru, atau unggah berkas ke Google Drive dari sini.')}
        </span>
        {hasActiveFilter && (
          <button type="button" className="btn" onClick={onClearFilter}>{t("Reset filter")}{" "}</button>
        )}
      </div>
    );
  }

  if (viewMode === 'grid') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div className="file-grid" role="list">
          {entries.map((entry) => {
            const isSelected = selectedIds.has(entry.id);
            return (
              <div
                key={entry.id}
                role="listitem"
                className={`grid-item${isSelected ? ' selected' : ''}`}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('button, input, a')) return;
                  onToggleSelect(entry.id);
                }}
                onDoubleClick={(e) => {
                  if ((e.target as HTMLElement).closest('button, input, a')) return;
                  onOpenEntry(entry);
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelect(entry.id)}
                      aria-label={t`Pilih ${entry.name}`}
                    />
                    <span style={{ display: 'inline-flex' }}>
                      {renderEntryIcon(entry)}
                    </span>
                  </div>
                  {renderSyncBadge(entry)}
                </div>
                <button
                  type="button"
                  className="name-btn"
                  style={{ width: '100%', whiteSpace: 'normal', wordBreak: 'break-word' }}
                  title={entry.name}
                  onClick={() => onOpenEntry(entry)}
                >
                  {middleTruncate(entry.name, 26)}
                </button>
                {entry.isDirectory && <div className="meta num">{folderCountLabel(getStats(entry))}</div>}
                <div className="meta num" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>
                    {entry.isDirectory
                      ? folderSizeLabel(getStats(entry))
                      : formatBytes(entry.size)}
                  </span>
                  <span>{formatTimestamp(entry.modifiedAt)}</span>
                </div>
                <div
                  className="row-actions"
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                >
                  {entry.source !== 'gdrive' && (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        title={t("Ganti nama (F2)")}
                        aria-label={t`Ganti nama ${entry.name}`}
                        onClick={() => onRenameEntry(entry)}
                      >
                        <Pencil size={14} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title={t("Tampilkan di Explorer")}
                        aria-label={t`Tampilkan ${entry.name} di Explorer`}
                        onClick={() => onRevealEntry(entry)}
                      >
                        <FolderOpen size={14} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title={t("Unggah ke Google Drive")}
                        aria-label={t`Unggah ${entry.name} ke Google Drive`}
                        onClick={() => onUploadEntries([entry])}
                      >
                        <UploadCloud size={14} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('Pindah ke Recycle Bin')}
                        aria-label={t`Hapus ${entry.name} ke Recycle Bin`}
                        onClick={() => onTrashEntries([entry])}
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                      </button>
                    </>
                  )}
                  {entry.source !== 'local' && (
                    <button
                      type="button"
                      className="icon-btn"
                      title={t("Unduh ke Komputer")}
                      aria-label={t`Unduh ${entry.name}`}
                      onClick={() => onDownloadEntries([entry])}
                    >
                      <Download size={14} strokeWidth={1.5} />
                    </button>
                  )}
                  {entry.webViewLink && (
                    <button
                      type="button"
                      className="icon-btn"
                      title={t("Buka di Google Drive")}
                      aria-label={t`Buka ${entry.name} di browser`}
                      onClick={() => window.filedeck?.openExternalUrl(entry.webViewLink!)}
                    >
                      <ExternalLink size={14} strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {renderPaginationBar()}
      </div>
    );
  }

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown size={12} strokeWidth={1.5} />;
    return sortDir === 'asc' ? (
      <ArrowUp size={12} strokeWidth={1.6} />
    ) : (
      <ArrowDown size={12} strokeWidth={1.6} />
    );
  };

  return (
    <div className="table-shell">
      <div className="table-scroll">
        <table className={`file-table${density === 'compact' ? ' compact' : ''}`}>
          <thead>
            <tr>
              <th style={{ width: '36px' }}>
                <input
                  type="checkbox"
                  ref={selectAllRef}
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  aria-label={t('Pilih semua baris')}
                />
              </th>
              <th>
                <button type="button" className="sort-btn" onClick={() => onSortChange('name')}>
                  <span>{t("Nama")}</span>
                  {renderSortIcon('name')}
                </button>
              </th>
              <th>{t("Sumber")}</th>
              <th className="num">
                <button type="button" className="sort-btn" onClick={() => onSortChange('size')}>
                  <span>{t("Ukuran")}</span>
                  {renderSortIcon('size')}
                </button>
              </th>
              <th>
                <button type="button" className="sort-btn" onClick={() => onSortChange('modifiedAt')}>
                  <span>{t("Diubah")}</span>
                  {renderSortIcon('modifiedAt')}
                </button>
              </th>
              <th>
                <button type="button" className="sort-btn" onClick={() => onSortChange('syncStatus')}>
                  <span>{t("Status")}</span>
                  {renderSortIcon('syncStatus')}
                </button>
              </th>
              <th style={{ width: '132px', textAlign: 'right' }}>{t("Aksi")}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const selected = selectedIds.has(entry.id);
              return (
                <tr
                  key={entry.id}
                  className={selected ? 'selected' : undefined}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, input, a')) return;
                    onToggleSelect(entry.id);
                  }}
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, input, a')) return;
                    onOpenEntry(entry);
                  }}
                >
                  <td>
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => onToggleSelect(entry.id)}
                      aria-label={t`Pilih ${entry.name}`}
                    />
                  </td>
                  <td>
                    <div className="name-cell">
                      {renderEntryIcon(entry)}
                      <div style={{ minWidth: 0 }}>
                        <button
                          type="button"
                          className="name-btn"
                          title={entry.name}
                          onClick={() => onOpenEntry(entry)}
                        >
                          {middleTruncate(entry.name, 40)}
                        </button>
                        {entry.isDirectory && <div className="meta num">{folderCountLabel(getStats(entry))}</div>}
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="meta">
                      {entry.source === 'both'
                        ? t("Lokal + Drive")
                        : entry.source === 'gdrive'
                          ? 'Google Drive'
                          : t("Komputer")}
                    </span>
                  </td>
                  <td className="num">
                    {entry.isDirectory
                      ? folderSizeLabel(getStats(entry))
                      : formatBytes(entry.size)}
                  </td>
                  <td className="mono meta">{formatTimestamp(entry.modifiedAt)}</td>
                  <td>{renderSyncBadge(entry)}</td>
                  <td>
                    <div className="row-actions">
                      {entry.source !== 'gdrive' && (
                        <>
                          <button
                            type="button"
                            className="icon-btn"
                            title={t("Ganti nama (F2)")}
                            aria-label={t`Ganti nama ${entry.name}`}
                            onClick={() => onRenameEntry(entry)}
                          >
                            <Pencil size={14} strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title={t("Tampilkan di Explorer")}
                            aria-label={t`Tampilkan ${entry.name} di Explorer`}
                            onClick={() => onRevealEntry(entry)}
                          >
                            <FolderOpen size={14} strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title={t("Unggah ke Google Drive")}
                            aria-label={t`Unggah ${entry.name} ke Google Drive`}
                            onClick={() => onUploadEntries([entry])}
                          >
                            <UploadCloud size={14} strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title={t('Pindah ke Recycle Bin')}
                            aria-label={t`Hapus ${entry.name} ke Recycle Bin`}
                            onClick={() => onTrashEntries([entry])}
                          >
                            <Trash2 size={14} strokeWidth={1.5} />
                          </button>
                        </>
                      )}
                      {entry.source !== 'local' && (
                        <button
                          type="button"
                          className="icon-btn"
                          title={t("Unduh ke Komputer")}
                          aria-label={t`Unduh ${entry.name}`}
                          onClick={() => onDownloadEntries([entry])}
                        >
                          <Download size={14} strokeWidth={1.5} />
                        </button>
                      )}
                      {entry.webViewLink && (
                        <button
                          type="button"
                          className="icon-btn"
                          title={t("Buka di Google Drive")}
                          aria-label={t`Buka ${entry.name} di browser`}
                          onClick={() => window.filedeck?.openExternalUrl(entry.webViewLink!)}
                        >
                          <ExternalLink size={14} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {renderPaginationBar()}
    </div>
  );
};
