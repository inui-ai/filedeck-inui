import { t } from '../../shared/i18n';
import React from 'react';
import {
  BookOpen,
  Cloud,
  FolderPlus,
  HardDrive,
  Languages,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimestamp } from '../../shared/format';
import type { DriveAuthStatus, RootFolder, SyncTask } from '../../shared/types';
import type { AppLanguage } from '../../shared/i18n';
import filedeckLogo from '../assets/logo.png';
import { FolderNameIcon } from './MaterialIcon';

export type NavMode =
  | { kind: 'local'; path: string; rootId: string }
  | { kind: 'gdrive'; section: 'my_drive' | 'shared' | 'trash'; folderId: string }
  | { kind: 'sync_queue' }
  | { kind: 'docs' };

interface SidebarProps {
  language: AppLanguage;
  onToggleLanguage: () => void;
  roots: RootFolder[];
  activeNav: NavMode | null;
  driveAuth: DriveAuthStatus;
  syncTasks: SyncTask[];
  theme: 'dark' | 'light';
  onSelectNav: (nav: NavMode) => void;
  onAddLocalRoot: () => void;
  onRemoveLocalRoot: (root: RootFolder) => void;
  onOpenSearch: () => void;
  onOpenRecycleBin: () => void;
  onOpenDriveSettings: () => void;
  onToggleTheme: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  language,
  onToggleLanguage,
  roots,
  activeNav,
  driveAuth,
  syncTasks,
  theme,
  onSelectNav,
  onAddLocalRoot,
  onRemoveLocalRoot,
  onOpenSearch,
  onOpenRecycleBin,
  onOpenDriveSettings,
  onToggleTheme,
}) => {
  const activeQueueCount = syncTasks.filter(
    (t) => t.status === 'queued' || t.status === 'running',
  ).length;
  const firstLocalRoot = roots[0];

  return (
    <div className="sidebar-shell">
      <nav className="sidebar-rail" aria-label={t("Pintasan utama")}>
        <div className="rail-top">
          <div className="brand-mark" title="FileDeck">
            <img src={filedeckLogo} alt="FileDeck" className="brand-logo-img" />
          </div>

          <button
            type="button"
            className={`rail-btn${activeNav?.kind === 'local' ? ' active' : ''}`}
            title={t("Folder Komputer")}
            aria-label={t("Buka Folder Komputer")}
            onClick={() => {
              if (firstLocalRoot) {
                onSelectNav({
                  kind: 'local',
                  path: firstLocalRoot.path,
                  rootId: firstLocalRoot.id,
                });
              } else {
                onAddLocalRoot();
              }
            }}
          >
            <HardDrive size={17} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            className={`rail-btn${activeNav?.kind === 'gdrive' ? ' active' : ''}`}
            title="Google Drive"
            aria-label={t("Buka Google Drive")}
            onClick={() => onSelectNav({ kind: 'gdrive', section: 'my_drive', folderId: 'root' })}
          >
            <Cloud size={17} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            className={`rail-btn${activeNav?.kind === 'sync_queue' ? ' active' : ''}`}
            title={t("Antrean Sinkronisasi")}
            aria-label={t("Buka Antrean Sinkronisasi")}
            onClick={() => onSelectNav({ kind: 'sync_queue' })}
          >
            <RefreshCw size={17} strokeWidth={1.6} />
            {activeQueueCount > 0 && <span className="rail-badge num">{activeQueueCount}</span>}
          </button>

          <div className="rail-divider" aria-hidden="true" />

          <button
            type="button"
            className="rail-btn"
            title={t("Cari file cepat (Ctrl+K)")}
            aria-label={t("Cari file cepat")}
            onClick={onOpenSearch}
          >
            <Search size={17} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            className={`rail-btn${activeNav?.kind === 'docs' ? ' active' : ''}`}
            title={t("Panduan & Cara Kerja Google Drive")}
            aria-label={t("Panduan & Cara Kerja Google Drive")}
            onClick={() => onSelectNav({ kind: 'docs' })}
          >
            <BookOpen size={17} strokeWidth={1.6} />
          </button>
        </div>

        <div className="rail-bottom">
          <button
            type="button"
            className="rail-btn"
            onClick={onToggleLanguage}
            title={language === 'id' ? 'Switch to English' : 'Ganti ke bahasa Indonesia'}
            aria-label={language === 'id' ? 'Switch to English' : 'Ganti ke bahasa Indonesia'}
          >
            <Languages size={17} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="rail-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? t("Ganti ke tema terang") : t("Ganti ke tema gelap")}
            aria-label={theme === 'dark' ? t("Ganti ke tema terang") : t("Ganti ke tema gelap")}
          >
            {theme === 'dark' ? <Sun size={17} strokeWidth={1.6} /> : <Moon size={17} strokeWidth={1.6} />}
          </button>

          <button
            type="button"
            className="rail-btn"
            onClick={onOpenDriveSettings}
            title={t("Pengaturan Google Drive")}
            aria-label={t("Pengaturan Google Drive")}
          >
            <Settings size={17} strokeWidth={1.6} />
          </button>
        </div>
      </nav>

      <aside className="sidebar" aria-label={t("Navigasi folder dan penyimpanan")}>
        <div className="sidebar-header">
          <div>
            <div className="brand-title">FileDeck</div>
            <div className="brand-meta">{t("Lokal & Google Drive")}</div>
          </div>
          <span className="lime-pill num">{t`${roots.length} folder`}</span>
        </div>

        <div className="nav-section first">
          <div className="nav-label-row">
            <span className="nav-label">{t("Folder Komputer")}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={onAddLocalRoot}
              title={t("Tambah folder komputer")}
              aria-label={t("Tambah folder komputer")}
            >
              <FolderPlus size={15} strokeWidth={1.5} />
            </button>
          </div>

          {roots.map((root) => {
            const isActive = activeNav?.kind === 'local' && activeNav.rootId === root.id;
            return (
              <div key={root.id} className="nav-item-row">
                <button
                  type="button"
                  className={`nav-item${isActive ? ' active' : ''}`}
                  onClick={() => onSelectNav({ kind: 'local', path: root.path, rootId: root.id })}
                >
                  <span className="nav-item-left">
                    <FolderNameIcon name={root.label} size={18} />
                    <span>{root.label}</span>
                  </span>
                  <span className="nav-count num">{root.itemCount}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn nav-remove-btn"
                  title={t`Hapus ${root.label} dari daftar`}
                  aria-label={t`Hapus ${root.label} dari daftar`}
                  onClick={() => onRemoveLocalRoot(root)}
                >
                  <X size={13} strokeWidth={1.6} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="nav-item"
            title={t('Buka Recycle Bin Windows')}
            onClick={onOpenRecycleBin}
          >
            <span className="nav-item-left">
              <Trash2 size={16} strokeWidth={1.5} />
              <span>Recycle Bin</span>
            </span>
          </button>
        </div>

        <div className="nav-section">
          <div className="nav-label-row">
            <span className="nav-label">Google Drive</span>
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenDriveSettings}
              title={t("Pengaturan Google Drive")}
              aria-label={t("Pengaturan Google Drive")}
            >
              <Settings size={15} strokeWidth={1.5} />
            </button>
          </div>

          <button
            type="button"
            className={`nav-item${
              activeNav?.kind === 'gdrive' && activeNav.section === 'my_drive' ? ' active' : ''
            }`}
            onClick={() => onSelectNav({ kind: 'gdrive', section: 'my_drive', folderId: 'root' })}
          >
            <span className="nav-item-left">
              <Cloud size={16} strokeWidth={1.5} />
              <span>My Drive</span>
            </span>
          </button>

          <button
            type="button"
            className={`nav-item${
              activeNav?.kind === 'gdrive' && activeNav.section === 'shared' ? ' active' : ''
            }`}
            onClick={() => onSelectNav({ kind: 'gdrive', section: 'shared', folderId: 'root' })}
          >
            <span className="nav-item-left">
              <Share2 size={16} strokeWidth={1.5} />
              <span>{t("Dibagikan")}</span>
            </span>
          </button>

          <button
            type="button"
            className={`nav-item${
              activeNav?.kind === 'gdrive' && activeNav.section === 'trash' ? ' active' : ''
            }`}
            onClick={() => onSelectNav({ kind: 'gdrive', section: 'trash', folderId: 'root' })}
          >
            <span className="nav-item-left">
              <Trash2 size={16} strokeWidth={1.5} />
              <span>{t("Sampah Drive")}</span>
            </span>
          </button>
        </div>

        <div className="nav-section">
          <div className="nav-label-row">
            <span className="nav-label">{t("Aktivitas")}</span>
          </div>
          <button
            type="button"
            className={`nav-item${activeNav?.kind === 'sync_queue' ? ' active' : ''}`}
            onClick={() => onSelectNav({ kind: 'sync_queue' })}
          >
            <span className="nav-item-left">
              <RefreshCw size={16} strokeWidth={1.5} />
              <span>{t("Antrean sinkronisasi")}</span>
            </span>
            {activeQueueCount > 0 ? (
              <span className="lime-pill num">{activeQueueCount}</span>
            ) : (
              <span className="nav-count num">{syncTasks.length}</span>
            )}
          </button>
        </div>

        <div className="nav-section">
          <div className="nav-label-row">
            <span className="nav-label">{t("Dokumentasi")}</span>
          </div>
          <button
            type="button"
            className={`nav-item${activeNav?.kind === 'docs' ? ' active' : ''}`}
            onClick={() => onSelectNav({ kind: 'docs' })}
          >
            <span className="nav-item-left">
              <BookOpen size={16} strokeWidth={1.5} />
              <span>{t('Cara kerja & Google Drive')}</span>
            </span>
          </button>
        </div>

        <div className="sidebar-footer">
          <div className="drive-status-card">
            <div className="status-inline">
              <span
                className={`status-dot${
                  driveAuth.connected ? ' connected' : driveAuth.error ? ' error' : ''
                }`}
              />
              <span>
                {driveAuth.connected ? t("Google Drive terhubung") : t("Google Drive belum aktif")}
              </span>
            </div>
            {driveAuth.email && <div className="meta">{driveAuth.email}</div>}
            {driveAuth.lastSyncedAt && (
              <div className="meta mono">Sync {formatTimestamp(driveAuth.lastSyncedAt)}</div>
            )}
            <button type="button" className="btn" onClick={onOpenDriveSettings}>
              {driveAuth.connected ? t("Kelola akun") : t("Hubungkan Google Drive")}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
