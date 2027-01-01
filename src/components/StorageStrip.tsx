import { t } from '../../shared/i18n';
import React from 'react';
import { Cloud } from 'lucide-react';
import { formatBytes, formatTimestamp } from '../../shared/format';
import type { DriveAuthStatus, FileCategory, StorageSummary } from '../../shared/types';

interface StorageStripProps {
  summary: StorageSummary | null;
  driveAuth: DriveAuthStatus;
  activeLocationLabel?: string;
  onOpenDriveSettings: () => void;
}

const CATEGORY_COLORS: Record<FileCategory, string> = {
  documents: 'var(--entity-docs)',
  media: 'var(--entity-media)',
  archives: 'var(--entity-archives)',
  installers: 'var(--entity-installers)',
  code: 'var(--entity-code)',
  other: 'var(--entity-other)',
};

export const StorageStrip: React.FC<StorageStripProps> = ({
  summary,
  driveAuth,
  activeLocationLabel,
  onOpenDriveSettings,
}) => {
  const categories = summary?.categories ?? [];
  const totalCategoryBytes = categories.reduce((acc, item) => acc + item.localBytes, 0);
  const nonEmptyCategories = categories
    .filter((c) => c.localBytes > 0)
    .sort((a, b) => b.localBytes - a.localBytes);
  const topCategories = nonEmptyCategories.slice(0, 3);

  const localUsed = summary?.localUsedBytes ?? 0;
  const localTotal = summary?.localTotalBytes ?? 0;
  const localPct = localTotal > 0 ? Math.round((localUsed / localTotal) * 100) : 0;

  const driveUsed = summary?.driveUsedBytes ?? 0;
  const driveTotal = summary?.driveTotalBytes ?? 0;
  const drivePct = driveTotal > 0 ? Math.round((driveUsed / driveTotal) * 100) : 0;

  return (
    <section className="storage-strip" aria-label={t("Ringkasan kapasitas penyimpanan")}>
      <div className="storage-card">
        <div className="storage-head">
          <span className="storage-title">{t("Penyimpanan komputer")}{" "}{activeLocationLabel ? ` · ${activeLocationLabel}` : ''}
          </span>
          <span className="lime-pill num">{t`${localPct}% disk terpakai`}</span>
        </div>

        <div className="storage-figures-row">
          <div className="storage-figure num">
            <strong>{formatBytes(localUsed)}</strong>
            <span>{t`dari ${formatBytes(localTotal)}`}</span>
          </div>

          {totalCategoryBytes > 0 && (
            <div className="mix-highlights">
              {topCategories.map((cat) => {
                const pct = Math.round((cat.localBytes / totalCategoryBytes) * 100);
                return (
                  <div key={cat.category} className="mix-stat">
                    <span className="mix-stat-pct num">{pct}%</span>
                    <span className="meta num">
                      {t(cat.label)} · {formatBytes(cat.localBytes)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="stacked-bar" role="img" aria-label={t("Komposisi ukuran file berdasarkan kategori")}>
          {totalCategoryBytes > 0 ? (
            nonEmptyCategories.map((cat) => (
              <div
                key={cat.category}
                className="stacked-seg"
                title={`${t(cat.label)}: ${formatBytes(cat.localBytes)}`}
                style={{
                  width: `${Math.max(2, (cat.localBytes / totalCategoryBytes) * 100)}%`,
                  background: CATEGORY_COLORS[cat.category],
                }}
              />
            ))
          ) : (
            <div className="stacked-seg" style={{ width: '100%', background: 'var(--surface-raised)' }} />
          )}
        </div>

        <div className="category-legend">
          {totalCategoryBytes > 0 ? (
            <>
              <span className="legend-item" style={{ color: 'var(--text-strong)', fontWeight: 500 }}>
                <span>{activeLocationLabel ? t`Isi ${activeLocationLabel}:` : t("Isi folder:")}</span>
                <span className="num">{formatBytes(totalCategoryBytes)}</span>
              </span>
              {nonEmptyCategories.slice(0, 5).map((cat) => (
                <span key={cat.category} className="legend-item">
                  <span
                    className="legend-swatch"
                    style={{ background: CATEGORY_COLORS[cat.category] }}
                  />
                  <span>{t(cat.label)}</span>
                  <span className="num">{formatBytes(cat.localBytes)}</span>
                </span>
              ))}
            </>
          ) : (
            <span>{t("Folder ini kosong (0 B)")}</span>
          )}
        </div>
      </div>

      <div className="storage-card drive-hero">
        <div className="storage-head">
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <Cloud size={15} strokeWidth={1.6} style={{ color: 'var(--accent-strong)', flexShrink: 0 }} />
            <span className="storage-title">Google Drive</span>
          </span>
          {summary?.updatedAt && (
            <span className="meta mono">{t("Diperbarui")}{" "}{formatTimestamp(summary.updatedAt)}</span>
          )}
        </div>

        {driveAuth.connected ? (
          <>
            <div className="storage-figures-row">
              <div className="storage-figure num">
                <strong>{formatBytes(driveUsed)}</strong>
                <span>{driveTotal > 0 ? t`dari ${formatBytes(driveTotal)}` : t("terpakai")}</span>
              </div>
              {driveTotal > 0 && <span className="lime-pill num">{t`${drivePct}% terpakai`}</span>}
            </div>

            <div className="stacked-bar" aria-label={t`Kuota Google Drive terpakai ${drivePct}%`}>
              <div
                className="stacked-seg"
                style={{
                  width: `${driveUsed <= 0 ? 0 : Math.min(100, Math.max(2, drivePct))}%`,
                  background: 'var(--accent)',
                }}
              />
            </div>

            <div className="category-legend" style={{ justifyContent: 'space-between' }}>
              <span>
                {driveTotal > 0
                  ? t`Tersedia ${formatBytes(Math.max(0, driveTotal - driveUsed))}`
                  : t('Akun aktif')}
              </span>
              {driveAuth.email && <span className="mono">{driveAuth.email}</span>}
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: 'var(--text-base)', fontWeight: 500, color: 'var(--text-strong)' }}>
              {driveAuth.configured
                ? t("Kredensial OAuth siap dihubungkan")
                : t("Cadangkan & sinkronkan ke Google Drive")}
            </div>
            <div className="meta">
              {driveAuth.configured
                ? t("Selesaikan login Google untuk memantau kuota cloud dan menyinkronkan folder.")
                : t("Hubungkan akun Google Drive Anda untuk backup otomatis dan akses lintas perangkat.")}
            </div>
            <div>
              <button type="button" className="btn btn-primary" onClick={onOpenDriveSettings}>{t("Hubungkan Google Drive")}{" "}</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
