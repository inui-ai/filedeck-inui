import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ConfigStore } from './configStore';
import { GoogleDriveService } from './gdriveService';
import { LocalFsService } from './localFs';
import { openWindowsRecycleBin } from './recycleBin';
import { reconcileEntries } from '../../shared/format';
import { setLanguage, t } from '../../shared/i18n';
import type { DriveCredentialsInput, FolderStatsTarget, OrganizeSuggestion } from '../../shared/types';

function loadDotEnvIfPresent(): void {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore malformed .env
  }
}

let mainWindow: BrowserWindow | null = null;

function getDevServerUrl(): string {
  return process.env.VITE_DEV_SERVER_URL ||
    (process.argv.includes('--dev') ? 'http://localhost:5173' : '');
}

const productionIndexUrl = pathToFileURL(
  path.join(__dirname, '../../../dist/index.html'),
).href;

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const senderUrl = event.senderFrame?.url ?? '';
  const devUrl = getDevServerUrl();
  try {
    if (devUrl) {
      return new URL(senderUrl).origin === new URL(devUrl).origin;
    }
    return senderUrl === productionIndexUrl;
  } catch {
    return false;
  }
}

function registerHandler(
  channel: string,
  listener: (event: IpcMainInvokeEvent, ...args: any[]) => unknown,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event)) {
      throw new Error(t("Akses IPC ditolak: pengirim tidak dikenal."));
    }
    return listener(event, ...args);
  });
}

function createWindow(): BrowserWindow {
  const iconPath = path.join(__dirname, '../../../build/icon.png');
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#151619',
    title: 'FileDeck',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = getDevServerUrl();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      if (!devUrl || new URL(targetUrl).origin !== new URL(devUrl).origin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../../../dist/index.html'));
  }

  return win;
}

app.whenReady().then(() => {
  loadDotEnvIfPresent();

  const configStore = new ConfigStore();
  const localFs = new LocalFsService(configStore);
  const gdrive = new GoogleDriveService(configStore);

  let localChangeQueue: Promise<unknown> = Promise.resolve();
  const publishLocalHistory = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('filedeck:local-history', localFs.history.state());
    }
  };
  const runLocalChange = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = localChangeQueue.then(operation);
    localChangeQueue = result.catch(() => undefined);
    return result.finally(() => {
      localFs.invalidateLocalCaches();
      publishLocalHistory();
    });
  };
  const runDriveChange = async <T>(operation: () => Promise<T>): Promise<T> => {
    try { return await operation(); }
    finally {
      gdrive.invalidateMetadata();
      localFs.invalidateLocalCaches();
    }
  };

  mainWindow = createWindow();

  gdrive.onTasksChange((tasks) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('filedeck:sync-update', tasks);
    }
  });

  registerHandler('filedeck:get-roots', () => localFs.getRootSummaries());
  registerHandler('filedeck:get-local-history', () => localFs.history.state());
  registerHandler('filedeck:undo-local', () => runLocalChange(() => localFs.history.undo()));
  registerHandler('filedeck:redo-local', () => runLocalChange(() => localFs.history.redo()));
  registerHandler('filedeck:set-language', (_evt, language: unknown) => {
    if (language === 'id' || language === 'en') setLanguage(language);
  });
  registerHandler('filedeck:invalidate-local-caches', () => {
    localFs.invalidateLocalCaches();
    gdrive.invalidateMetadata();
  });
  registerHandler('filedeck:folder-stats', (_evt, target: FolderStatsTarget) => {
    if (target?.source === 'local' && typeof target.path === 'string') {
      return localFs.getFolderStats(target.path);
    }
    if (target?.source === 'gdrive' && typeof target.folderId === 'string' && target.folderId) {
      return gdrive.getFolderStats(target.folderId);
    }
    throw new Error(t("Folder tidak valid."));
  });

  registerHandler('filedeck:add-local-root', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: t("Pilih folder komputer untuk dikelola"),
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const folderPath = res.filePaths[0];
    const id = `custom-${Date.now()}`;
    const label = path.basename(folderPath) || folderPath;
    configStore.addCustomRoot({ id, label, path: folderPath, pinned: true });
    localFs.invalidateLocalCaches();
    const all = await localFs.getRootSummaries();
    return all.find((r) => r.path === folderPath) ?? null;
  });

  registerHandler('filedeck:remove-local-root', (_evt, rootId: string) => runLocalChange(async () => {
    configStore.removeRoot(rootId);
    localFs.history.clear();
    return { ok: true };
  }));

  registerHandler('filedeck:list-local', async (_evt, dirPath: string) => {
    const localItems = await localFs.listDirectory(dirPath);
    const mappedDriveFolder = configStore.getMappedDriveFolder(dirPath);
    if (!mappedDriveFolder || !gdrive.hasSavedTokens()) {
      return localItems;
    }
    try {
      const driveItems = await gdrive.listFiles(mappedDriveFolder, 'my_drive');
      return reconcileEntries(localItems, driveItems);
    } catch {
      // Offline / expired token: fall back to the plain local listing.
      return localItems;
    }
  });
  registerHandler('filedeck:search-files', (_evt, query: string, rootPath?: string) =>
    localFs.searchFiles(query, rootPath),
  );
  registerHandler('filedeck:create-local-folder', (_evt, parentPath: string, name: string) =>
    runLocalChange(() => localFs.createFolder(parentPath, name)),
  );
  registerHandler('filedeck:rename-local', (_evt, targetPath: string, newName: string) =>
    runLocalChange(() => localFs.renameItem(targetPath, newName)),
  );
  registerHandler('filedeck:move-local', (_evt, sourcePaths: string[], destDir: string) =>
    runLocalChange(() => localFs.moveItems(sourcePaths, destDir)),
  );
  registerHandler('filedeck:trash-local', (_evt, targetPaths: string[]) =>
    runLocalChange(() => localFs.trashItems(targetPaths)),
  );
  registerHandler('filedeck:open-recycle-bin', () => openWindowsRecycleBin());
  registerHandler('filedeck:open-local', (_evt, targetPath: string) => localFs.openItem(targetPath));
  registerHandler('filedeck:reveal-local', (_evt, targetPath: string) =>
    localFs.revealItem(targetPath),
  );
  registerHandler('filedeck:preview-organize', (_evt, dirPath: string) =>
    localFs.previewOrganize(dirPath),
  );
  registerHandler('filedeck:apply-organize', (_evt, suggestions: OrganizeSuggestion[]) =>
    runLocalChange(() => localFs.applyOrganize(suggestions)),
  );

  registerHandler('filedeck:get-storage-summary', async (_evt, activeLocalPath?: string) => {
    const [local, driveQuota] = await Promise.all([
      localFs.getDiskAndCategoryUsage(activeLocalPath),
      gdrive.getStorageQuota(),
    ]);
    return {
      localUsedBytes: local.localUsedBytes,
      localTotalBytes: local.localTotalBytes,
      driveUsedBytes: driveQuota.usedBytes,
      driveTotalBytes: driveQuota.totalBytes,
      categories: local.categories,
      updatedAt: new Date().toISOString(),
    };
  });

  registerHandler('filedeck:drive-auth-status', () => gdrive.getAuthStatus());
  registerHandler('filedeck:save-drive-credentials', (_evt, creds: DriveCredentialsInput) => {
    if (
      !creds ||
      typeof creds.clientId !== 'string' ||
      typeof creds.clientSecret !== 'string' ||
      !creds.clientId.trim() ||
      !creds.clientSecret.trim()
    ) {
      return { ok: false, message: t("Client ID dan Client Secret wajib diisi.") };
    }
    try {
      configStore.setDriveCredentials(creds.clientId, creds.clientSecret);
      gdrive.invalidateMetadata();
      return { ok: true, message: t("Kredensial Google OAuth disimpan terenkripsi.") };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error ? error.message : t("Gagal menyimpan kredensial terenkripsi."),
      };
    }
  });
  registerHandler('filedeck:connect-drive', () => gdrive.connectWithOAuth());
  registerHandler('filedeck:disconnect-drive', () => gdrive.disconnect());
  registerHandler(
    'filedeck:list-drive',
    (_evt, folderId?: string, section?: 'my_drive' | 'shared' | 'trash') =>
      gdrive.listFiles(folderId, section),
  );
  registerHandler('filedeck:create-drive-folder', (_evt, parentId: string, name: string) =>
    runDriveChange(() => gdrive.createFolder(parentId, name)),
  );
  registerHandler('filedeck:upload-to-drive', (_evt, localPaths: string[], driveFolderId?: string) => {
    if (!Array.isArray(localPaths)) {
      throw new Error(t("Daftar file unggahan tidak valid."));
    }
    const safePaths = localPaths.map((p) => localFs.assertSafePath(p));
    return runDriveChange(() => gdrive.uploadFiles(safePaths, driveFolderId));
  });
  registerHandler('filedeck:download-from-drive', (_evt, fileIds: string[], destDir?: string) => {
    if (!Array.isArray(fileIds)) {
      throw new Error(t("Daftar ID file Drive tidak valid."));
    }
    const safeDest = destDir ? localFs.assertSafeDestination(destDir) : undefined;
    return runDriveChange(() => gdrive.downloadFiles(fileIds, safeDest));
  });
  registerHandler('filedeck:sync-folder-to-drive', (_evt, localDir: string, driveFolderId?: string) => {
    const safeDir = localFs.assertSafePath(localDir);
    return runDriveChange(() => gdrive.syncLocalFolderToDrive(safeDir, driveFolderId));
  });
  registerHandler('filedeck:pick-dest-dir', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: t("Pilih folder tujuan"),
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    localFs.allowPickedDestination(res.filePaths[0]);
    return res.filePaths[0];
  });
  registerHandler('filedeck:get-sync-tasks', () => gdrive.getSyncTasks());
  registerHandler('filedeck:retry-sync-task', (_evt, taskId: string) => {
    if (typeof taskId !== 'string') return null;
    return runDriveChange(() => gdrive.retryTask(taskId));
  });
  registerHandler('filedeck:cancel-sync-task', (_evt, taskId: string) => {
    if (typeof taskId !== 'string') return { ok: false, message: t("ID tugas tidak valid.") };
    return gdrive.cancelTask(taskId);
  });
  registerHandler('filedeck:clear-finished-sync-tasks', () => gdrive.clearFinishedTasks());
  registerHandler('filedeck:open-external', async (_evt, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
