import { getLanguage, localizeMessage, t } from '../shared/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  FolderInput,
  FolderPlus,
  FolderTree,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { DriveDocsView } from './components/DriveDocsView';
import { DriveSettingsModal } from './components/DriveSettingsModal';
import { FileTable, type SortDir, type SortField } from './components/FileTable';
import { FolderCard } from './components/FolderCard';
import { FolderMetrics } from './components/FolderStatsLabel';
import { OrganizeModal } from './components/OrganizeModal';
import { ConfirmTrashDialog, TextPromptDialog } from './components/PromptDialogs';
import { SearchPalette } from './components/SearchPalette';
import { Sidebar, type NavMode } from './components/Sidebar';
import { StorageStrip } from './components/StorageStrip';
import { SyncQueueView } from './components/SyncQueueView';
import { entryStatsTarget, folderStatsKey, useFolderStats } from './hooks/useFolderStats';
import { useLanguage } from './hooks/useLanguage';
import type {
  DriveAuthStatus,
  FileCategory,
  FileEntry,
  LocalHistoryState,
  FolderStatsTarget,
  OrganizeSuggestion,
  RootFolder,
  StorageSummary,
  SyncTask,
} from '../shared/types';

type SourceFilter = 'all' | 'local' | 'gdrive' | 'pending';
const PAGE_SIZE = 40;
const THEME_STORAGE_KEY = 'filedeck.theme';
const NAV_STORAGE_KEY = 'filedeck.nav';
const VIEW_STORAGE_KEY = 'filedeck.view';

type StoredNav = {
  nav: NavMode;
  driveTrail?: Array<{ id: string; name: string }>;
};

function readStoredTheme(): 'dark' | 'light' {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

type StoredView = {
  viewMode: 'list' | 'grid';
  density: 'comfortable' | 'compact';
  sortField: SortField;
  sortDir: SortDir;
};

function readStoredView(): StoredView {
  const fallback: StoredView = {
    viewMode: 'list',
    density: 'comfortable',
    sortField: 'name',
    sortDir: 'asc',
  };
  try {
    const raw = window.localStorage.getItem(VIEW_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredView>;
    return {
      viewMode: parsed.viewMode === 'grid' ? 'grid' : 'list',
      density: parsed.density === 'compact' ? 'compact' : 'comfortable',
      sortField:
        parsed.sortField === 'size' ||
        parsed.sortField === 'modifiedAt' ||
        parsed.sortField === 'syncStatus'
          ? parsed.sortField
          : 'name',
      sortDir: parsed.sortDir === 'desc' ? 'desc' : 'asc',
    };
  } catch {
    return fallback;
  }
}

function readStoredNav(): StoredNav | null {
  try {
    const raw = window.localStorage.getItem(NAV_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredNav>;
    const nav = parsed.nav;
    if (!nav || typeof nav !== 'object') return null;
    const driveTrail = Array.isArray(parsed.driveTrail)
      ? parsed.driveTrail.filter(
          (crumb) => crumb && typeof crumb.id === 'string' && typeof crumb.name === 'string',
        )
      : undefined;
    if (nav.kind === 'local' && typeof nav.path === 'string' && typeof nav.rootId === 'string') {
      return { nav, driveTrail };
    }
    if (
      nav.kind === 'gdrive' &&
      typeof nav.folderId === 'string' &&
      (nav.section === 'my_drive' || nav.section === 'shared' || nav.section === 'trash')
    ) {
      return { nav, driveTrail };
    }
    if (nav.kind === 'sync_queue') {
      return { nav: { kind: 'sync_queue' } };
    }
    if (nav.kind === 'docs') {
      return { nav: { kind: 'docs' } };
    }
    return null;
  } catch {
    return null;
  }
}

export const App: React.FC = () => {
  const { language, toggleLanguage } = useLanguage();
  const [theme, setTheme] = useState<'dark' | 'light'>(() => readStoredTheme());
  const [roots, setRoots] = useState<RootFolder[]>([]);
  const [activeNav, setActiveNav] = useState<NavMode | null>(null);
  const [driveTrail, setDriveTrail] = useState<Array<{ id: string; name: string }>>([
    { id: 'root', name: 'My Drive' },
  ]);

  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [storageSummary, setStorageSummary] = useState<StorageSummary | null>(null);
  const [driveAuth, setDriveAuth] = useState<DriveAuthStatus>({ configured: false, connected: false });
  const [syncTasks, setSyncTasks] = useState<SyncTask[]>([]);

  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FileCategory>('all');
  const [inlineQuery, setInlineQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>(() => readStoredView().viewMode);
  const [density, setDensity] = useState<'comfortable' | 'compact'>(
    () => readStoredView().density,
  );
  const [sortField, setSortField] = useState<SortField>(() => readStoredView().sortField);
  const [sortDir, setSortDir] = useState<SortDir>(() => readStoredView().sortDir);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [localHistory, setLocalHistory] = useState<LocalHistoryState>({ canUndo: false, canRedo: false });
  const historyBusyRef = useRef(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
  const [trashTargets, setTrashTargets] = useState<FileEntry[] | null>(null);
  const [trashBusy, setTrashBusy] = useState(false);
  const [organizeState, setOrganizeState] = useState<{
    folderPath: string;
    suggestions: OrganizeSuggestion[];
    busy: boolean;
  } | null>(null);
  const loadRequestId = useRef(0);
  const storageRequestId = useRef(0);

  const anyModalOpen =
    showDriveModal ||
    showSearch ||
    showNewFolder ||
    renameTarget !== null ||
    trashTargets !== null ||
    organizeState !== null;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage unavailable; theme just won't persist.
    }
  }, [theme]);

  useEffect(() => {
    if (!activeNav) return;
    try {
      window.localStorage.setItem(
        NAV_STORAGE_KEY,
        JSON.stringify({ nav: activeNav, driveTrail } satisfies StoredNav),
      );
    } catch {
      // Storage unavailable; navigation just won't persist.
    }
  }, [activeNav, driveTrail]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        VIEW_STORAGE_KEY,
        JSON.stringify({ viewMode, density, sortField, sortDir } satisfies StoredView),
      );
    } catch {
      // Storage unavailable; view preferences just won't persist.
    }
  }, [viewMode, density, sortField, sortDir]);

  useEffect(() => {
    // A filter change hides rows; drop the selection so bulk actions never
    // touch items the user can no longer see.
    setSelectedIds(new Set());
  }, [sourceFilter, categoryFilter, inlineQuery]);

  const showToast = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  const refreshStorage = useCallback(async (localPath?: string) => {
    if (!window.filedeck) return;
    const requestId = ++storageRequestId.current;
    try {
      const summary = await window.filedeck.getStorageSummary(localPath);
      if (requestId === storageRequestId.current) setStorageSummary(summary);
    } catch {
      // Keep the last available storage summary.
    }
  }, []);

  const refreshMetadata = useCallback(async (localPath?: string, includeStorage = true) => {
    if (!window.filedeck) return;
    if (includeStorage) void refreshStorage(localPath);
    const [rootList, auth, tasks] = await Promise.all([
      window.filedeck.getRoots(),
      window.filedeck.getDriveAuthStatus(),
      window.filedeck.getSyncTasks(),
    ]);
    setRoots(rootList);
    setDriveAuth(auth);
    setSyncTasks(tasks);
    return rootList;
  }, [refreshStorage]);

  const refreshSyncTasks = useCallback(async () => {
    if (!window.filedeck) return;
    try {
      setSyncTasks(await window.filedeck.getSyncTasks());
    } catch {
      // Keep the current list if the queue cannot be read.
    }
  }, []);

  const loadDirectory = useCallback(
    async (nav: NavMode) => {
      if (!window.filedeck) return;
      if (nav.kind === 'sync_queue' || nav.kind === 'docs') {
        loadRequestId.current += 1;
        setLoading(false);
        setError(null);
        setSelectedIds(new Set());
        return;
      }

      const requestId = ++loadRequestId.current;
      setLoading(true);
      setError(null);
      setSelectedIds(new Set());

      try {
        if (nav.kind === 'local') {
          void refreshStorage(nav.path);
          const items = await window.filedeck.listLocalFiles(nav.path);
          if (requestId !== loadRequestId.current) return;
          setEntries(items);
        } else {
          const auth = await window.filedeck.getDriveAuthStatus();
          if (requestId !== loadRequestId.current) return;
          setDriveAuth(auth);
          if (!auth.connected) {
            setEntries([]);
          } else {
            const items = await window.filedeck.listDriveFiles(nav.folderId, nav.section);
            if (requestId !== loadRequestId.current) return;
            setEntries(items);
          }
        }
      } catch (err) {
        if (requestId !== loadRequestId.current) return;
        setError(err instanceof Error ? err.message : t("Gagal memuat folder."));
      } finally {
        if (requestId === loadRequestId.current) setLoading(false);
      }
    },
    [refreshStorage],
  );

  useEffect(() => {
    if (!window.filedeck) return;
    const unsubscribe = window.filedeck.onLocalHistoryChange(setLocalHistory);
    void window.filedeck.getLocalHistory().then(setLocalHistory).catch(() => undefined);
    return unsubscribe;
  }, []);

  const handleHistory = useCallback(async (direction: 'undo' | 'redo') => {
    if (!window.filedeck || historyBusyRef.current) return;
    historyBusyRef.current = true;
    try {
      const result = direction === 'undo'
        ? await window.filedeck.undoLocal()
        : await window.filedeck.redoLocal();
      if (result.message) showToast(result.message);
    } catch (error) {
      showToast(error instanceof Error ? error.message : t('Tindakan tidak dapat diselesaikan.'));
    } finally {
      if (activeNav) await loadDirectory(activeNav);
      await refreshMetadata(activeNav?.kind === 'local' ? activeNav.path : undefined).catch(() => undefined);
      historyBusyRef.current = false;
    }
  }, [activeNav, loadDirectory, refreshMetadata, showToast]);

  const handleOpenRecycleBin = useCallback(async () => {
    try {
      if (!window.filedeck) throw new Error('Desktop bridge unavailable');
      const result = await window.filedeck.openRecycleBin();
      if (!result.ok) showToast(result.message || t('Gagal membuka Recycle Bin Windows.'));
    } catch {
      showToast(t('Gagal membuka Recycle Bin Windows.'));
    }
  }, [showToast]);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      if (!window.filedeck) {
        setLoading(false);
        setError(t("Bridge desktop Electron belum tersedia. Jalankan melalui Electron."));
        return;
      }
      try {
        const rootList = (await refreshMetadata(undefined, false)) ?? [];
        if (!mounted) return;

        const stored = readStoredNav();
        let initial: NavMode | null = null;

        if (stored) {
          const storedNav = stored.nav;
          if (storedNav.kind === 'local') {
            const navPath = storedNav.path;
            const navRootId = storedNav.rootId;
            const normalizedNavPath = navPath.replace(/[\\/]+$/, '').toLowerCase();
            const root =
              rootList.find((r) => r.id === navRootId) ??
              rootList.find((r) => {
                const base = r.path.replace(/[\\/]+$/, '').toLowerCase();
                return (
                  normalizedNavPath === base ||
                  normalizedNavPath.startsWith(`${base}${base.includes('\\') ? '\\' : '/'}`)
                );
              });
            if (root) {
              initial = { kind: 'local', path: navPath, rootId: root.id };
            }
          } else if (storedNav.kind === 'gdrive') {
            initial = storedNav;
            if (stored.driveTrail && stored.driveTrail.length > 0) {
              setDriveTrail(stored.driveTrail);
            }
          } else {
            initial = storedNav;
          }
        }

        if (!initial && rootList.length > 0) {
          initial = { kind: 'local', path: rootList[0].path, rootId: rootList[0].id };
        }

        if (initial) {
          if (initial.kind !== 'local') void refreshStorage();
          setActiveNav(initial);
          try {
            await loadDirectory(initial);
          } catch {
            // Saved subfolder may have been moved/deleted; fall back to the root.
            if (initial.kind === 'local') {
              const fallbackRoot = rootList.find((r) => r.id === initial.rootId) ?? rootList[0];
              if (fallbackRoot) {
                const fallbackNav: NavMode = {
                  kind: 'local',
                  path: fallbackRoot.path,
                  rootId: fallbackRoot.id,
                };
                setActiveNav(fallbackNav);
                await loadDirectory(fallbackNav);
              }
            }
          }
        } else {
          void refreshStorage();
          setLoading(false);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : t("Gagal memuat data awal."));
          setLoading(false);
        }
      }
    };
    void init();

    const unsub = window.filedeck?.onSyncUpdate((tasks) => {
      setSyncTasks(tasks);
    });

    return () => {
      mounted = false;
      unsub?.();
    };
  }, [loadDirectory, refreshMetadata, refreshStorage]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      const isSearchShortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      // F2 / Delete must never fire while typing or interacting with a form
      // control; Ctrl+K is still allowed from the filter controls.
      if (isEditable && !isSearchShortcut) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
        const direction = key === 'y' || e.shiftKey ? 'redo' : 'undo';
        if (direction === 'undo' ? localHistory.canUndo : localHistory.canRedo) {
          e.preventDefault();
          void handleHistory(direction);
        }
      } else if (isSearchShortcut) {
        e.preventDefault();
        setShowSearch(true);
      } else if (e.key === 'F2' && selectedIds.size === 1) {
        const target = entries.find((item) => selectedIds.has(item.id));
        if (target && target.source !== 'gdrive') {
          e.preventDefault();
          setRenameTarget(target);
        }
      } else if (e.key === 'Delete' && selectedIds.size > 0 && activeNav?.kind === 'local') {
        const targets = entries.filter((item) => selectedIds.has(item.id) && item.source !== 'gdrive');
        if (targets.length > 0) {
          e.preventDefault();
          setTrashTargets(targets);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeNav, anyModalOpen, entries, selectedIds, localHistory, handleHistory]);

  const handleSelectNav = useCallback(
    (nav: NavMode) => {
      setActiveNav(nav);
      setInlineQuery('');
      if (nav.kind === 'gdrive') {
        const label =
          nav.section === 'shared'
            ? 'Dibagikan'
            : nav.section === 'trash'
              ? 'Sampah Drive'
              : 'My Drive';
        setDriveTrail([{ id: nav.folderId, name: label }]);
      }
      void loadDirectory(nav);
    },
    [loadDirectory],
  );

  const handleAddLocalRoot = useCallback(async () => {
    try {
      const added = await window.filedeck?.addLocalRoot();
      if (added) {
        await refreshMetadata(added.path).catch(() => undefined);
        handleSelectNav({ kind: 'local', path: added.path, rootId: added.id });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal menambahkan folder."));
    }
  }, [handleSelectNav, refreshMetadata, showToast]);

  const handleRemoveLocalRoot = useCallback(
    async (root: RootFolder) => {
      if (!window.filedeck) return;
      try {
        const res = await window.filedeck.removeLocalRoot(root.id);
        if (!res.ok) throw new Error(res.message || t("Gagal menghapus folder dari daftar."));
        const updatedRoots = (await refreshMetadata()) ?? [];
        if (activeNav?.kind === 'local' && activeNav.rootId === root.id) {
          if (updatedRoots.length > 0) {
            handleSelectNav({
              kind: 'local',
              path: updatedRoots[0].path,
              rootId: updatedRoots[0].id,
            });
          } else {
            setActiveNav(null);
            setEntries([]);
            setError(null);
            setSelectedIds(new Set());
          }
        }
        showToast(t`"${root.label}" dihapus dari daftar.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : t("Gagal menghapus folder dari daftar."));
      }
    },
    [activeNav, handleSelectNav, refreshMetadata, showToast],
  );

  const visibleEntries = useMemo(() => {
    const cleanInline = inlineQuery.trim().toLowerCase();
    const filtered = entries.filter((entry) => {
      if (cleanInline && !entry.name.toLowerCase().includes(cleanInline)) return false;
      if (sourceFilter === 'local' && entry.source === 'gdrive') return false;
      if (sourceFilter === 'gdrive' && entry.source === 'local') return false;
      if (sourceFilter === 'pending' && entry.syncStatus !== 'modified' && entry.syncStatus !== 'local_only') {
        return false;
      }
      if (categoryFilter !== 'all' && !entry.isDirectory && entry.category !== categoryFilter) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name, getLanguage() === 'en' ? 'en' : 'id');
      } else if (sortField === 'size') {
        cmp = a.size - b.size;
      } else if (sortField === 'modifiedAt') {
        cmp = new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime();
      } else {
        cmp = a.syncStatus.localeCompare(b.syncStatus);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return filtered;
  }, [categoryFilter, entries, inlineQuery, sortDir, sortField, sourceFilter, getLanguage()]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeNav, sourceFilter, categoryFilter, inlineQuery, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(visibleEntries.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedEntries = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return visibleEntries.slice(start, start + PAGE_SIZE);
  }, [safePage, visibleEntries]);

  const selectedEntries = useMemo(
    () => entries.filter((e) => selectedIds.has(e.id)),
    [selectedIds, entries],
  );

  const localSelectedEntries = useMemo(
    () => selectedEntries.filter((entry) => entry.source !== 'gdrive'),
    [selectedEntries],
  );

  const pinnedFolders = useMemo(() => roots.filter((r) => r.pinned).slice(0, 3), [roots]);
  const activeStatsTarget = useMemo<FolderStatsTarget | null>(() => {
    if (activeNav?.kind === 'local') return { source: 'local', path: activeNav.path };
    if (activeNav?.kind === 'gdrive' && activeNav.section !== 'trash' &&
      (activeNav.section === 'my_drive' || activeNav.folderId !== 'root') && driveAuth.connected) {
      return { source: 'gdrive', folderId: activeNav.folderId };
    }
    return null;
  }, [activeNav, driveAuth.connected]);
  const statsTargets = useMemo(() => {
    const targets = loading || (activeNav?.kind !== 'local' && activeNav?.kind !== 'gdrive') ? [] : pagedEntries.flatMap((entry) => {
      const target = entryStatsTarget(entry);
      return target ? [target] : [];
    });
    if (activeNav?.kind === 'local') {
      targets.unshift(...pinnedFolders.map((folder) => ({ source: 'local' as const, path: folder.path })));
    }
    if (activeStatsTarget) targets.unshift(activeStatsTarget);
    return targets;
  }, [activeNav?.kind, activeStatsTarget, loading, pagedEntries, pinnedFolders]);
  const statsRevision = useMemo(() => ({ entries, roots }), [entries, roots]);
  const folderStats = useFolderStats(statsTargets, statsRevision);

  const localBreadcrumbs = useMemo(() => {
    if (activeNav?.kind !== 'local') return [];
    const matchedRoot = roots.find((r) => r.id === activeNav.rootId);
    if (!matchedRoot) return [{ label: activeNav.path, path: activeNav.path }];

    const rootNorm = matchedRoot.path.replace(/[\\/]+$/, '');
    const currNorm = activeNav.path.replace(/[\\/]+$/, '');
    const crumbs = [{ label: matchedRoot.label, path: matchedRoot.path }];
    const sep = matchedRoot.path.includes('/') && !matchedRoot.path.includes('\\') ? '/' : '\\';

    if (
      currNorm.length > rootNorm.length &&
      currNorm.toLowerCase().startsWith(`${rootNorm.toLowerCase()}${sep}`)
    ) {
      const rest = currNorm.slice(rootNorm.length).replace(/^[\\/]+/, '');
      const segments = rest.split(/[\\/]/).filter(Boolean);
      let acc = rootNorm;
      for (const seg of segments) {
        acc = `${acc}${sep}${seg}`;
        crumbs.push({ label: seg, path: acc });
      }
    }
    return crumbs;
  }, [activeNav, roots]);

  const handleOpenEntry = async (entry: FileEntry) => {
    if (!window.filedeck) return;
    try {
      if (entry.isDirectory) {
        if (entry.source === 'gdrive' && activeNav?.kind === 'gdrive') {
          const folderId = entry.driveFileId || entry.id.replace('gdrive:', '');
          setDriveTrail((prev) => [...prev, { id: folderId, name: entry.name }]);
          const next: NavMode = { kind: 'gdrive', section: activeNav.section, folderId };
          setActiveNav(next);
          void loadDirectory(next);
        } else if (entry.source === 'gdrive') {
          // A Drive-only folder merged into a local listing by reconcileEntries.
          const folderId = entry.driveFileId || entry.id.replace('gdrive:', '');
          setDriveTrail([
            { id: 'root', name: 'My Drive' },
            { id: folderId, name: entry.name },
          ]);
          const next: NavMode = { kind: 'gdrive', section: 'my_drive', folderId };
          setActiveNav(next);
          void loadDirectory(next);
        } else if (activeNav?.kind === 'local') {
          const next: NavMode = { kind: 'local', path: entry.path, rootId: activeNav.rootId };
          setActiveNav(next);
          void loadDirectory(next);
        }
        return;
      }

      if (entry.source !== 'gdrive') {
        const res = await window.filedeck.openLocalItem(entry.path);
        if (!res.ok && res.message) showToast(res.message);
      } else if (entry.webViewLink) {
        await window.filedeck.openExternalUrl(entry.webViewLink);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal membuka item."));
    }
  };

  const handleUploadEntries = async (targets: FileEntry[]) => {
    if (!window.filedeck) return;
    if (!driveAuth.connected) {
      setShowDriveModal(true);
      showToast(t("Hubungkan akun Google Drive terlebih dahulu untuk mengunggah file."));
      return;
    }
    const paths = targets.filter((t) => t.source !== 'gdrive').map((t) => t.path);
    if (paths.length === 0) {
      showToast(t("Pilih minimal satu item lokal untuk diunggah."));
      return;
    }
    const targetFolderId = activeNav?.kind === 'gdrive' ? activeNav.folderId : 'root';
    showToast(t`Mengunggah ${paths.length} item ke Google Drive...`);
    try {
      const tasks = await window.filedeck.uploadToDrive(paths, targetFolderId);
      await refreshMetadata(activeNav?.kind === 'local' ? activeNav.path : undefined).catch(
        () => undefined,
      );
      if (activeNav?.kind === 'gdrive') await loadDirectory(activeNav);
      const failed = tasks.filter((task) => task.status === 'failed');
      if (failed.length > 0) {
        showToast(
          t`${tasks.length - failed.length} berhasil, ${failed.length} gagal: ${
            failed[0].error ?? t("Kesalahan tidak diketahui.")
          }`,
        );
      } else {
        showToast(t`Selesai mengunggah ${tasks.length} file ke Google Drive.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal mengunggah file ke Google Drive."));
    }
  };

  const handleDownloadEntries = async (targets: FileEntry[]) => {
    if (!window.filedeck) return;
    const ids = targets.filter((t) => t.driveFileId).map((t) => t.driveFileId!);
    if (ids.length === 0) return;

    const destDir = await window.filedeck.pickDestinationDirectory();
    if (!destDir) return;
    showToast(t`Mengunduh ${ids.length} item ke ${destDir}...`);
    try {
      const tasks = await window.filedeck.downloadFromDrive(ids, destDir);
      await refreshMetadata(activeNav?.kind === 'local' ? activeNav.path : undefined).catch(
        () => undefined,
      );
      if (activeNav?.kind === 'local') await loadDirectory(activeNav);
      const failed = tasks.filter((task) => task.status === 'failed');
      if (failed.length > 0) {
        showToast(
          t`${tasks.length - failed.length} berhasil, ${failed.length} gagal: ${
            failed[0].error ?? t("Kesalahan tidak diketahui.")
          }`,
        );
      } else {
        showToast(t`Berhasil mengunduh ${tasks.length} file dari Google Drive.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal mengunduh file dari Google Drive."));
    }
  };

  const handleMoveSelected = async () => {
    if (!window.filedeck || activeNav?.kind !== 'local') return;
    const destDir = await window.filedeck.pickDestinationDirectory();
    if (!destDir) return;
    const paths = selectedEntries.filter((e) => e.source !== 'gdrive').map((e) => e.path);
    if (paths.length === 0) return;
    try {
      const res = await window.filedeck.moveLocalItems(paths, destDir);
      if (!res.ok) throw new Error(res.message || t("Gagal memindahkan item."));
      showToast(res.message || t('Item dipindahkan.'));
      setSelectedIds(new Set());
      await Promise.all([loadDirectory(activeNav), refreshMetadata(activeNav.path)]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal memindahkan file."));
    }
  };

  const handleSyncActiveFolder = async () => {
    if (!window.filedeck || activeNav?.kind !== 'local') return;
    if (!driveAuth.connected) {
      setShowDriveModal(true);
      return;
    }
    showToast(t("Menyinkronkan folder aktif ke Google Drive..."));
    try {
      const tasks = await window.filedeck.syncLocalFolderToDrive(activeNav.path);
      await Promise.all([
        loadDirectory(activeNav),
        refreshMetadata(activeNav.path).catch(() => undefined),
      ]);
      const failed = tasks.filter((task) => task.status === 'failed');
      if (failed.length > 0) {
        showToast(
          t`${tasks.length - failed.length} berhasil, ${failed.length} gagal: ${
            failed[0].error ?? t("Kesalahan tidak diketahui.")
          }`,
        );
      } else {
        showToast(
          tasks.length === 0
            ? t("Semua file di folder ini sudah selaras dengan Google Drive.")
            : t`${tasks.length} file disinkronkan ke Google Drive.`,
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal menyinkronkan folder ke Google Drive."));
    }
  };

  const handleRetrySyncTask = async (taskId: string) => {
    if (!window.filedeck) return;
    try {
      await window.filedeck.retrySyncTask(taskId);
      await refreshSyncTasks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal mengulang tugas."));
    }
  };

  const handleCancelSyncTask = async (taskId: string) => {
    if (!window.filedeck) return;
    try {
      const res = await window.filedeck.cancelSyncTask(taskId);
      if (res.message) showToast(res.message);
      await refreshSyncTasks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal membatalkan tugas."));
    }
  };

  const handleClearFinishedSyncTasks = async () => {
    if (!window.filedeck) return;
    try {
      const res = await window.filedeck.clearFinishedSyncTasks();
      if (res.message) showToast(res.message);
      await refreshSyncTasks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal membersihkan riwayat."));
    }
  };

  const handleRefreshActive = async () => {
    if (!window.filedeck || !activeNav || activeNav.kind === 'sync_queue') return;
    try {
      await window.filedeck.invalidateLocalCaches();
      await Promise.all([
        loadDirectory(activeNav),
        refreshMetadata(activeNav.kind === 'local' ? activeNav.path : undefined),
      ]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal menyegarkan folder."));
    }
  };

  const handleOpenOrganize = async () => {
    if (!window.filedeck || activeNav?.kind !== 'local') return;
    try {
      const suggestions = await window.filedeck.previewOrganize(activeNav.path);
      setOrganizeState({ folderPath: activeNav.path, suggestions, busy: false });
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("Gagal memindai folder."));
    }
  };

  const handleApplyOrganize = async (selected: OrganizeSuggestion[]) => {
    if (!window.filedeck || !organizeState || activeNav?.kind !== 'local') return;
    if (selected.length === 0) return;
    setOrganizeState((prev) => (prev ? { ...prev, busy: true } : null));
    try {
      const res = await window.filedeck.applyOrganize(selected);
      if (!res.ok) throw new Error(res.message || t("Gagal merapikan folder."));
      setOrganizeState(null);
      showToast(res.message || t("Folder berhasil dirapikan."));
      await loadDirectory(activeNav);
      await refreshMetadata(activeNav.path).catch(() => undefined);
    } catch (err) {
      setOrganizeState(null);
      showToast(err instanceof Error ? err.message : t("Gagal merapikan folder."));
    }
  };

  const hasActiveFilter =
    sourceFilter !== 'all' || categoryFilter !== 'all' || inlineQuery.trim() !== '';
  const hasNoRoots = roots.length === 0 && activeNav === null;
  const activeLocationLabel =
    activeNav?.kind === 'local'
      ? localBreadcrumbs[localBreadcrumbs.length - 1]?.label
      : undefined;
  const canNavigateUp =
    (activeNav?.kind === 'local' && localBreadcrumbs.length > 1) ||
    (activeNav?.kind === 'gdrive' && driveTrail.length > 1);

  const handleNavigateUp = () => {
    if (activeNav?.kind === 'local' && localBreadcrumbs.length > 1) {
      const parent = localBreadcrumbs[localBreadcrumbs.length - 2];
      handleSelectNav({ kind: 'local', path: parent.path, rootId: activeNav.rootId });
    } else if (activeNav?.kind === 'gdrive' && driveTrail.length > 1) {
      const nextTrail = driveTrail.slice(0, -1);
      const parent = nextTrail[nextTrail.length - 1];
      setDriveTrail(nextTrail);
      const next: NavMode = { kind: 'gdrive', section: activeNav.section, folderId: parent.id };
      setActiveNav(next);
      setInlineQuery('');
      void loadDirectory(next);
    }
  };

  return (
    <div className="app-shell">
      <Sidebar
        language={language}
        onToggleLanguage={toggleLanguage}
        roots={roots}
        activeNav={activeNav}
        driveAuth={driveAuth}
        syncTasks={syncTasks}
        theme={theme}
        onSelectNav={handleSelectNav}
        onAddLocalRoot={() => void handleAddLocalRoot()}
        onRemoveLocalRoot={(root) => void handleRemoveLocalRoot(root)}
        onOpenSearch={() => setShowSearch(true)}
        onOpenRecycleBin={() => void handleOpenRecycleBin()}
        onOpenDriveSettings={() => setShowDriveModal(true)}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      <main className="main-pane">
        <header className="topbar">
          <nav className="breadcrumbs" aria-label={t("Lokasi folder")}>
            {canNavigateUp && (
              <button
                type="button"
                className="icon-btn"
                title={t("Kembali ke folder induk")}
                aria-label={t("Kembali ke folder induk")}
                onClick={handleNavigateUp}
              >
                <ArrowLeft size={15} strokeWidth={1.6} />
              </button>
            )}
            {activeNav?.kind === 'local' &&
              localBreadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.path}>
                  {idx > 0 && <ChevronRight size={14} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />}
                  <button
                    type="button"
                    className={`crumb-btn${idx === localBreadcrumbs.length - 1 ? ' current' : ''}`}
                    onClick={() =>
                      handleSelectNav({ kind: 'local', path: crumb.path, rootId: activeNav.rootId })
                    }
                  >
                    {crumb.label}
                  </button>
                </React.Fragment>
              ))}

            {activeNav?.kind === 'gdrive' &&
              driveTrail.map((crumb, idx) => (
                <React.Fragment key={`${crumb.id}-${idx}`}>
                  {idx > 0 && <ChevronRight size={14} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />}
                  <button
                    type="button"
                    className={`crumb-btn${idx === driveTrail.length - 1 ? ' current' : ''}`}
                    onClick={() => {
                      const nextTrail = driveTrail.slice(0, idx + 1);
                      setDriveTrail(nextTrail);
                      const next: NavMode = {
                        kind: 'gdrive',
                        section: activeNav.section,
                        folderId: crumb.id,
                      };
                      setActiveNav(next);
                      void loadDirectory(next);
                    }}
                  >
                    {idx === 0 ? t(crumb.name) : crumb.name}
                  </button>
                </React.Fragment>
              ))}

            {activeNav?.kind === 'sync_queue' && (
              <span className="crumb-btn current">{t("Antrean Sinkronisasi")}</span>
            )}

            {activeNav?.kind === 'docs' && (
              <span className="crumb-btn current">{t("Dokumentasi & Cara Kerja Google Drive")}</span>
            )}
          </nav>

          <button
            type="button"
            className="search-trigger"
            title={t("Cari file atau folder...")}
            aria-label={t("Cari file atau folder...")}
            onClick={() => setShowSearch(true)}
          >
            <span className="search-trigger-left">
              <Search size={15} strokeWidth={1.5} />
              <span>{t("Cari file atau folder...")}</span>
            </span>
            <kbd>Ctrl K</kbd>
          </button>

          <div className="topbar-actions">
            {activeNav?.kind === 'local' && (
              <>
                <button
                  type="button"
                  className="btn"
                  title={t("Segarkan folder")}
                  aria-label={t("Segarkan folder")}
                  onClick={() => void handleRefreshActive()}
                >
                  <RefreshCw size={15} strokeWidth={1.5} />
                </button>
                <button type="button" className="btn" onClick={() => void handleOpenOrganize()}>
                  <FolderTree size={15} strokeWidth={1.5} />
                  <span>{t("Rapikan otomatis")}</span>
                </button>
                <button type="button" className="btn" onClick={() => setShowNewFolder(true)}>
                  <FolderPlus size={15} strokeWidth={1.5} />
                  <span>{t("Folder baru")}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleSyncActiveFolder()}
                >
                  <RefreshCw size={15} strokeWidth={1.5} />
                  <span>{t("Sinkronkan ke Drive")}</span>
                </button>
              </>
            )}

            {activeNav?.kind === 'gdrive' && (
              <>
                {activeNav.section === 'my_drive' && (
                  <button type="button" className="btn" onClick={() => setShowNewFolder(true)}>
                    <FolderPlus size={15} strokeWidth={1.5} />
                    <span>{t("Folder Drive baru")}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleRefreshActive()}
                >
                  <RefreshCw size={15} strokeWidth={1.5} />
                  <span>{t("Segarkan")}</span>
                </button>
              </>
            )}

            {activeNav?.kind === 'docs' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowDriveModal(true)}
              >
                <span>{t("Pengaturan Google Drive")}</span>
              </button>
            )}
          </div>
        </header>

        <div className="content-scroll">
          <div className="content-inner">
          {notice && (
            <div className="notice-bar" role="status">
              <span>{localizeMessage(notice)}</span>
              <button type="button" className="btn" onClick={() => setNotice(null)}>{t("Tutup")}{" "}</button>
            </div>
          )}

          {activeNav?.kind !== 'docs' && (
            <StorageStrip
              summary={storageSummary}
              driveAuth={driveAuth}
              activeLocationLabel={activeLocationLabel}
              onOpenDriveSettings={() => setShowDriveModal(true)}
            />
          )}

          {activeNav?.kind === 'local' && pinnedFolders.length > 0 && (
            <section aria-label={t("Folder tersemat")}>
              <div className="section-head" style={{ marginBottom: '10px' }}>
                <h2 className="section-title">{t("Folder tersemat")}</h2>
                <span className="meta">{t("Akses cepat folder utama komputer")}</span>
              </div>
              <div className="pinned-grid">
                {pinnedFolders.map((folder) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    stats={folderStats.get(folderStatsKey({ source: 'local', path: folder.path }))}
                    active={activeNav?.kind === 'local' && activeNav.path === folder.path}
                    onSelect={(f) => handleSelectNav({ kind: 'local', path: f.path, rootId: f.id })}
                  />
                ))}
              </div>
            </section>
          )}

          {activeNav?.kind === 'docs' ? (
            <DriveDocsView
              driveAuth={driveAuth}
              onOpenDriveSettings={() => setShowDriveModal(true)}
              onOpenSyncQueue={() => handleSelectNav({ kind: 'sync_queue' })}
            />
          ) : hasNoRoots ? (
            <div className="state-panel" role="status">
              <strong style={{ color: 'var(--text-strong)' }}>{t("Belum ada folder komputer")}</strong>
              <span className="meta">{t("Tambahkan folder yang ingin dikelola FileDeck. Semua file tetap berada di komputer Anda.")}{" "}</span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleAddLocalRoot()}
              >
                <FolderPlus size={15} strokeWidth={1.5} />
                <span>{t("Tambah folder")}</span>
              </button>
            </div>
          ) : activeNav?.kind === 'sync_queue' ? (
            <SyncQueueView
              tasks={syncTasks}
              onRetry={(taskId) => void handleRetrySyncTask(taskId)}
              onCancel={(taskId) => void handleCancelSyncTask(taskId)}
              onClearFinished={() => void handleClearFinishedSyncTasks()}
            />
          ) : (
            <div className="workspace-card">
              <div className="workspace-head">
                <div className="workspace-title-group">
                  <h2 className="workspace-title">
                    {activeNav?.kind === 'gdrive'
                      ? (driveTrail.length === 1 ? t(driveTrail[0].name) : driveTrail[driveTrail.length - 1]?.name) || 'Google Drive'
                      : activeLocationLabel || t("Daftar Berkas")}
                  </h2>
                  <span className="lime-pill num">{t`${visibleEntries.length} item`}</span>
                </div>

                <div className="workspace-tabs" role="group" aria-label={t('Filter sumber')}>
                  <button
                    type="button"
                    className="tab-pill"
                    aria-pressed={sourceFilter === 'all'}
                    onClick={() => setSourceFilter('all')}
                  >{t("Semua")}{" "}</button>
                  <button
                    type="button"
                    className="tab-pill"
                    aria-pressed={sourceFilter === 'local'}
                    onClick={() => setSourceFilter('local')}
                  >{t("Komputer")}{" "}</button>
                  <button
                    type="button"
                    className="tab-pill"
                    aria-pressed={sourceFilter === 'gdrive'}
                    onClick={() => setSourceFilter('gdrive')}
                  >
                    Google Drive
                  </button>
                  <button
                    type="button"
                    className="tab-pill"
                    aria-pressed={sourceFilter === 'pending'}
                    onClick={() => setSourceFilter('pending')}
                  >{t("Belum sync")}{" "}</button>
                </div>
              </div>

              {activeStatsTarget && (() => {
                const stats = folderStats.get(folderStatsKey(activeStatsTarget));
                return (
                  <div className="folder-stats-summary">
                    <span className="folder-summary-title">{t`Isi folder · ${activeStatsTarget.source === 'local' ? t('Lokal') : 'Google Drive'}`}</span>
                    <FolderMetrics stats={stats} />
                  </div>
                );
              })()}

              <div className="toolbar">
                <div className="toolbar-left">
                  <div className="inline-search">
                    <Search size={14} strokeWidth={1.5} className="inline-search-icon" />
                    <input
                      type="text"
                      className="input"
                      aria-label={t("Saring file di folder ini")}
                      placeholder={t("Saring di folder ini...")}
                      value={inlineQuery}
                      onChange={(e) => setInlineQuery(e.target.value)}
                    />
                    {inlineQuery && (
                      <button
                        type="button"
                        className="inline-search-clear"
                        aria-label={t("Bersihkan pencarian folder")}
                        onClick={() => setInlineQuery('')}
                      >
                        <X size={13} strokeWidth={1.6} />
                      </button>
                    )}
                  </div>

                  <div className="category-select">
                    <select
                      aria-label={t('Filter kategori file')}
                      className="input"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value as 'all' | FileCategory)}
                    >
                      <option value="all">{t("Semua jenis")}</option>
                      <option value="documents">{t("Dokumen")}</option>
                      <option value="media">Media</option>
                      <option value="archives">{t("Arsip")}</option>
                      <option value="installers">Installer</option>
                      <option value="code">{t("Kode & Konfig")}</option>
                      <option value="other">{t("Lainnya")}</option>
                    </select>
                    <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
                  </div>

                  {hasActiveFilter && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setSourceFilter('all');
                        setCategoryFilter('all');
                        setInlineQuery('');
                      }}
                    >{t("Hapus filter")}{" "}</button>
                  )}
                </div>

                <div className="toolbar-right">
                  <div className="seg-group" role="group" aria-label={t("Kepadatan baris")}>
                    <button
                      type="button"
                      aria-pressed={density === 'comfortable'}
                      onClick={() => setDensity('comfortable')}
                    >{t("Nyaman")}{" "}</button>
                    <button
                      type="button"
                      aria-pressed={density === 'compact'}
                      onClick={() => setDensity('compact')}
                    >{t("Ringkas")}{" "}</button>
                  </div>

                  <div className="seg-group" role="group" aria-label={t("Tampilan daftar atau kisi")}>
                    <button
                      type="button"
                      aria-pressed={viewMode === 'list'}
                      onClick={() => setViewMode('list')}
                      aria-label={t("Tampilan tabel")}
                    >
                      <List size={14} strokeWidth={1.5} />
                      <span>{t("Tabel")}</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === 'grid'}
                      onClick={() => setViewMode('grid')}
                      aria-label={t("Tampilan kisi")}
                    >
                      <LayoutGrid size={14} strokeWidth={1.5} />
                      <span>{t("Kisi")}</span>
                    </button>
                  </div>
                </div>
              </div>

              {selectedEntries.length > 0 && (
                <div className="bulk-bar" role="region" aria-label={t("Aksi item terpilih")}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <strong style={{ color: 'var(--text-strong)', fontSize: 'var(--text-sm)' }}>
                      {t`${selectedEntries.length} item dipilih`}
                    </strong>
                    <button type="button" className="btn" onClick={() => setSelectedIds(new Set())}>{t("Batal pilih")}{" "}</button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {activeNav?.kind === 'local' && localSelectedEntries.length > 0 && (
                      <>
                        <button type="button" className="btn" onClick={() => void handleMoveSelected()}>
                          <FolderInput size={14} strokeWidth={1.5} />
                          <span>{t("Pindah ke folder...")}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void handleUploadEntries(localSelectedEntries)}
                        >
                          <UploadCloud size={14} strokeWidth={1.5} />
                          <span>{t("Unggah ke Drive")}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => setTrashTargets(localSelectedEntries)}
                        >
                          <Trash2 size={14} strokeWidth={1.5} />
                          <span>{t("Hapus ke Recycle Bin")}</span>
                        </button>
                      </>
                    )}

                    {activeNav?.kind === 'gdrive' && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleDownloadEntries(selectedEntries)}
                      >
                        <Download size={14} strokeWidth={1.5} />
                        <span>{t("Unduh ke komputer")}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <FileTable
                entries={pagedEntries}
                folderStats={folderStats}
                totalItems={visibleEntries.length}
                currentPage={safePage}
                pageSize={PAGE_SIZE}
                onPageChange={(nextPage) => {
                  setCurrentPage(nextPage);
                  setSelectedIds(new Set());
                  document.querySelector('.content-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                loading={loading}
                error={error}
                viewMode={viewMode}
                density={density}
                selectedIds={selectedIds}
                sortField={sortField}
                sortDir={sortDir}
                isDriveSection={activeNav?.kind === 'gdrive'}
                driveConnected={driveAuth.connected}
                driveAuthError={driveAuth.error}
                hasActiveFilter={hasActiveFilter}
                onToggleSelect={(id) => {
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  });
                }}
                onToggleSelectAll={() => {
                  setSelectedIds((prev) => {
                    const allPageSelected =
                      pagedEntries.length > 0 && pagedEntries.every((e) => prev.has(e.id));
                    const next = new Set(prev);
                    if (allPageSelected) {
                      for (const item of pagedEntries) next.delete(item.id);
                    } else {
                      for (const item of pagedEntries) next.add(item.id);
                    }
                    return next;
                  });
                }}
                onSortChange={(field) => {
                  if (sortField === field) {
                    setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                  } else {
                    setSortField(field);
                    setSortDir('asc');
                  }
                }}
                onOpenEntry={(entry) => void handleOpenEntry(entry)}
                onRenameEntry={(entry) => setRenameTarget(entry)}
                onUploadEntries={(targets) => void handleUploadEntries(targets)}
                onDownloadEntries={(targets) => void handleDownloadEntries(targets)}
                onTrashEntries={(targets) => setTrashTargets(targets)}
                onRevealEntry={(entry) => void window.filedeck?.revealInExplorer(entry.path)}
                onRetry={() => activeNav && void loadDirectory(activeNav)}
                onClearFilter={() => {
                  setSourceFilter('all');
                  setCategoryFilter('all');
                  setInlineQuery('');
                }}
                onOpenDriveSettings={() => setShowDriveModal(true)}
              />
            </div>
          )}
          </div>
        </div>
      </main>

      {showDriveModal && (
        <DriveSettingsModal
          authStatus={driveAuth}
          onSaveCredentials={async (clientId, clientSecret) => {
            const res = await window.filedeck?.saveDriveCredentials({ clientId, clientSecret });
            if (res && !res.ok) throw new Error(res.message);
            await refreshMetadata(activeNav?.kind === 'local' ? activeNav.path : undefined);
          }}
          onConnect={async () => {
            if (!window.filedeck) return;
            const status = await window.filedeck.connectGoogleDrive();
            setDriveAuth(status);
            if (status.connected) {
              await refreshMetadata(activeNav?.kind === 'local' ? activeNav.path : undefined);
              if (activeNav?.kind === 'gdrive') await loadDirectory(activeNav);
              showToast(t`Terhubung ke Google Drive (${status.email}).`);
            } else if (status.error) {
              throw new Error(status.error);
            }
          }}
          onDisconnect={async () => {
            await window.filedeck?.disconnectGoogleDrive();
            await refreshMetadata(activeNav?.kind === 'local' ? activeNav.path : undefined);
            if (activeNav?.kind === 'gdrive') setEntries([]);
            showToast(t("Koneksi Google Drive diputus."));
          }}
          onClose={() => setShowDriveModal(false)}
        />
      )}

      {showSearch && (
        <SearchPalette
          onSelectResult={(item) => {
            if (item.isDirectory) {
              const targetNorm = item.path.replace(/[\\/]+$/, '').toLowerCase();
              const root = [...roots]
                .sort((a, b) => b.path.length - a.path.length)
                .find((r) => {
                  const base = r.path.replace(/[\\/]+$/, '').toLowerCase();
                  return (
                    targetNorm === base ||
                    targetNorm.startsWith(`${base}\\`) ||
                    targetNorm.startsWith(`${base}/`)
                  );
                });
              if (root) {
                handleSelectNav({ kind: 'local', path: item.path, rootId: root.id });
              }
            } else {
              void handleOpenEntry(item);
            }
          }}
          onClose={() => setShowSearch(false)}
        />
      )}

      {showNewFolder && activeNav && activeNav.kind !== 'sync_queue' && activeNav.kind !== 'docs' && (
        <TextPromptDialog
          title={activeNav.kind === 'gdrive' ? t("Buat folder Google Drive") : t("Buat folder baru")}
          label={t('Nama folder')}
          submitLabel={t('Buat folder')}
          onSubmit={async (name) => {
            if (!window.filedeck) return;
            const res =
              activeNav.kind === 'gdrive'
                ? await window.filedeck.createDriveFolder(activeNav.folderId, name)
                : await window.filedeck.createLocalFolder(activeNav.path, name);
            if (!res.ok) throw new Error(res.message || t("Gagal membuat folder."));
            setShowNewFolder(false);
            showToast(res.message || t("Folder dibuat."));
            await loadDirectory(activeNav);
          }}
          onClose={() => setShowNewFolder(false)}
        />
      )}

      {renameTarget && activeNav?.kind === 'local' && (
        <TextPromptDialog
          title={t("Ganti nama item")}
          label={t('Nama baru')}
          initialValue={renameTarget.name}
          submitLabel={t('Simpan nama')}
          onSubmit={async (newName) => {
            if (!window.filedeck) return;
            const res = await window.filedeck.renameLocalItem(renameTarget.path, newName);
            if (!res.ok) throw new Error(res.message || t("Gagal mengganti nama item."));
            setRenameTarget(null);
            showToast(res.message || t("Nama diperbarui."));
            await loadDirectory(activeNav);
          }}
          onClose={() => setRenameTarget(null)}
        />
      )}

      {trashTargets && activeNav?.kind === 'local' && (
        <ConfirmTrashDialog
          count={trashTargets.length}
          sampleName={trashTargets[0]?.name}
          busy={trashBusy}
          onConfirm={async () => {
            if (!window.filedeck) return;
            setTrashBusy(true);
            try {
              const res = await window.filedeck.trashLocalItems(trashTargets.map((t) => t.path));
              if (!res.ok) throw new Error(res.message || t("Gagal memindahkan item."));
              setTrashTargets(null);
              setSelectedIds(new Set());
              showToast(res.message || t('Dipindahkan ke Recycle Bin.'));
              await loadDirectory(activeNav);
              await refreshMetadata(activeNav.path).catch(() => undefined);
            } finally {
              setTrashBusy(false);
            }
          }}
          onClose={() => setTrashTargets(null)}
        />
      )}

      {organizeState && (
        <OrganizeModal
          folderPath={organizeState.folderPath}
          suggestions={organizeState.suggestions}
          busy={organizeState.busy}
          onConfirm={(selected) => void handleApplyOrganize(selected)}
          onClose={() => setOrganizeState(null)}
        />
      )}
    </div>
  );
};
