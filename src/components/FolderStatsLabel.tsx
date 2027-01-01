import { getLanguage, t } from '../../shared/i18n';
import { FileText, Folder, HardDrive } from 'lucide-react';
import { formatBytes } from '../../shared/format';
import type { FolderStats } from '../../shared/types';

export function folderCountLabel(stats: FolderStats | null | undefined): string {
  if (stats === undefined) return t("Menghitung…");
  if (stats === null) return t("Jumlah tidak tersedia");
  const prefix = stats.complete ? '' : t("Minimal ");
  const locale = getLanguage() === 'en' ? 'en-US' : 'id-ID';
  const fileUnit = getLanguage() === 'en' && stats.fileCount !== 1 ? 'files' : 'file';
  const folderUnit = getLanguage() === 'en' && stats.folderCount !== 1 ? 'folders' : 'folder';
  return `${prefix}${stats.fileCount.toLocaleString(locale)} ${fileUnit} · ${stats.folderCount.toLocaleString(locale)} ${folderUnit}`;
}

export function folderSizeLabel(stats: FolderStats | null | undefined): string {
  if (stats === undefined) return '…';
  if (stats === null || (!stats.sizeComplete && stats.sizeBytes === 0)) return t("Ukuran tidak tersedia");
  return `${stats.sizeComplete ? '' : t("Min. ")}${formatBytes(stats.sizeBytes)}`;
}

export function FolderMetrics({ stats }: { stats: FolderStats | null | undefined }) {
  const unavailable = stats === null ? '—' : '…';
  const locale = getLanguage() === 'en' ? 'en-US' : 'id-ID';
  const metrics = [
    { label: t('File'), icon: FileText, value: stats ? stats.fileCount.toLocaleString(locale) : unavailable },
    { label: 'Subfolder', icon: Folder, value: stats ? stats.folderCount.toLocaleString(locale) : unavailable },
    {
      label: t("Ukuran"), icon: HardDrive,
      value: stats ? (stats.sizeComplete || stats.sizeBytes > 0 ? formatBytes(stats.sizeBytes) : '—') : unavailable,
    },
  ];
  const note = stats === undefined ? t("Menghitung isi folder…")
    : stats === null ? t("Statistik belum tersedia")
      : !stats.complete ? t("Sebagian isi belum terhitung. Angka menunjukkan nilai minimal.")
        : !stats.sizeComplete ? t("Sebagian ukuran file belum tersedia. Ukuran yang tampil adalah minimum.")
          : t("Termasuk semua subfolder");

  return (
    <div className="folder-metrics">
      <div className="folder-metrics-grid">
        {metrics.map(({ label, icon: Icon, value }) => (
          <div className="folder-metric" key={label}>
            <span className="folder-metric-label"><Icon size={13} strokeWidth={1.7} aria-hidden="true" />{label}</span>
            <strong className="folder-metric-value num">{value}</strong>
          </div>
        ))}
      </div>
      <span className="folder-metrics-note">{note}</span>
    </div>
  );
}
