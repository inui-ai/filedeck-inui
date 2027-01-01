import { t } from '../../shared/i18n';
import React from 'react';
import { formatTimestamp } from '../../shared/format';
import type { FolderStats, RootFolder } from '../../shared/types';
import { FolderMetrics } from './FolderStatsLabel';

interface FolderCardProps {
  folder: RootFolder;
  stats: FolderStats | null | undefined;
  active: boolean;
  onSelect: (folder: RootFolder) => void;
}

const FOLDER_ACCENTS = [
  { back: '#14532d', front: '#16a34a', sheet: '#f0fdf4' },
  { back: '#9a3412', front: '#f97316', sheet: '#fff7ed' },
  { back: '#1e3a8a', front: '#3b82f6', sheet: '#eff6ff' },
];

export const FolderCard: React.FC<FolderCardProps> = ({ folder, stats, active, onSelect }) => {
  const paletteIndex =
    folder.id.includes('downloads') ? 1 : folder.id.includes('pictures') ? 2 : 0;
  const tone = FOLDER_ACCENTS[paletteIndex];

  const syncLabel =
    folder.syncStatus === 'synced'
      ? t`Tersinkron${folder.lastSyncedAt ? ` · ${formatTimestamp(folder.lastSyncedAt)}` : ''}`
      : folder.syncStatus === 'cloud'
        ? 'Google Drive'
        : t("Hanya lokal");

  return (
    <button
      type="button"
      className={`folder-card${active ? ' active' : ''}`}
      onClick={() => onSelect(folder)}
    >
      <div className="folder-card-heading">
      <svg
        width="42"
        height="36"
        viewBox="0 0 56 48"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0, position: 'relative', zIndex: 1 }}
      >
        <path
          d="M4 9C4 6.79086 5.79086 5 8 5H21L25 10H48C50.2091 10 52 11.7909 52 14V39C52 41.2091 50.2091 43 48 43H8C5.79086 43 4 41.2091 4 39V9Z"
          fill={tone.back}
        />
        <rect
          x="10"
          y="11"
          width="24"
          height="18"
          rx="3"
          transform="rotate(-4 10 11)"
          fill={tone.sheet}
          opacity="0.92"
        />
        <rect
          x="22"
          y="10"
          width="22"
          height="18"
          rx="3"
          transform="rotate(5 22 10)"
          fill="#ffffff"
          opacity="0.88"
        />
        <path
          d="M4 17C4 15.3431 5.34315 14 7 14H49C50.6569 14 52 15.3431 52 17V39C52 41.2091 50.2091 43 48 43H8C5.79086 43 4 41.2091 4 39V17Z"
          fill={tone.front}
        />
        <path
          d="M5 17C5 15.8954 5.89543 15 7 15H49C50.1046 15 51 15.8954 51 17V25C36 22 20 27 5 23V17Z"
          fill="rgb(255 255 255 / 0.22)"
        />
        <rect x="10" y="34" width="18" height="3" rx="1.5" fill="rgb(255 255 255 / 0.42)" />
      </svg>

      <div className="folder-card-body">
        <div className="folder-card-title">{folder.label}</div>
        <div className="folder-chip">
          <span
            className={`status-dot${folder.syncStatus === 'synced' ? ' connected' : ''}`}
          />
          <span>{syncLabel}</span>
        </div>
      </div>
      </div>
      <FolderMetrics stats={stats} />
    </button>
  );
};
