import { contextBridge, ipcRenderer } from 'electron';
import type {
  DriveCredentialsInput,
  FileDeckApi,
  FolderStatsTarget,
  OrganizeSuggestion,
  SyncTask,
} from '../../shared/types';

const api: FileDeckApi = {
  setLanguage: (language) => ipcRenderer.invoke('filedeck:set-language', language),
  getRoots: () => ipcRenderer.invoke('filedeck:get-roots'),
  invalidateLocalCaches: () => ipcRenderer.invoke('filedeck:invalidate-local-caches'),
  getFolderStats: (target: FolderStatsTarget) => ipcRenderer.invoke('filedeck:folder-stats', target),
  addLocalRoot: () => ipcRenderer.invoke('filedeck:add-local-root'),
  removeLocalRoot: (rootId: string) => ipcRenderer.invoke('filedeck:remove-local-root', rootId),
  listLocalFiles: (dirPath: string) => ipcRenderer.invoke('filedeck:list-local', dirPath),
  searchFiles: (query: string, rootPath?: string) =>
    ipcRenderer.invoke('filedeck:search-files', query, rootPath),
  createLocalFolder: (parentPath: string, name: string) =>
    ipcRenderer.invoke('filedeck:create-local-folder', parentPath, name),
  renameLocalItem: (targetPath: string, newName: string) =>
    ipcRenderer.invoke('filedeck:rename-local', targetPath, newName),
  moveLocalItems: (sourcePaths: string[], destinationDir: string) =>
    ipcRenderer.invoke('filedeck:move-local', sourcePaths, destinationDir),
  trashLocalItems: (targetPaths: string[]) => ipcRenderer.invoke('filedeck:trash-local', targetPaths),
  openRecycleBin: () => ipcRenderer.invoke('filedeck:open-recycle-bin'),
  openLocalItem: (targetPath: string) => ipcRenderer.invoke('filedeck:open-local', targetPath),
  revealInExplorer: (targetPath: string) => ipcRenderer.invoke('filedeck:reveal-local', targetPath),
  previewOrganize: (dirPath: string) => ipcRenderer.invoke('filedeck:preview-organize', dirPath),
  applyOrganize: (suggestions: OrganizeSuggestion[]) =>
    ipcRenderer.invoke('filedeck:apply-organize', suggestions),
  getLocalHistory: () => ipcRenderer.invoke('filedeck:get-local-history'),
  undoLocal: () => ipcRenderer.invoke('filedeck:undo-local'),
  redoLocal: () => ipcRenderer.invoke('filedeck:redo-local'),
  onLocalHistoryChange: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: Parameters<typeof callback>[0]) => callback(state);
    ipcRenderer.on('filedeck:local-history', listener);
    return () => { ipcRenderer.removeListener('filedeck:local-history', listener); };
  },
  getStorageSummary: (activeLocalPath?: string) =>
    ipcRenderer.invoke('filedeck:get-storage-summary', activeLocalPath),

  getDriveAuthStatus: () => ipcRenderer.invoke('filedeck:drive-auth-status'),
  saveDriveCredentials: (creds: DriveCredentialsInput) =>
    ipcRenderer.invoke('filedeck:save-drive-credentials', creds),
  connectGoogleDrive: () => ipcRenderer.invoke('filedeck:connect-drive'),
  disconnectGoogleDrive: () => ipcRenderer.invoke('filedeck:disconnect-drive'),
  listDriveFiles: (folderId?: string, section?: 'my_drive' | 'shared' | 'trash') =>
    ipcRenderer.invoke('filedeck:list-drive', folderId, section),
  createDriveFolder: (parentId: string, name: string) =>
    ipcRenderer.invoke('filedeck:create-drive-folder', parentId, name),
  uploadToDrive: (localPaths: string[], driveFolderId?: string) =>
    ipcRenderer.invoke('filedeck:upload-to-drive', localPaths, driveFolderId),
  downloadFromDrive: (driveFileIds: string[], destinationDir?: string) =>
    ipcRenderer.invoke('filedeck:download-from-drive', driveFileIds, destinationDir),
  syncLocalFolderToDrive: (localDirPath: string, driveFolderId?: string) =>
    ipcRenderer.invoke('filedeck:sync-folder-to-drive', localDirPath, driveFolderId),
  pickDestinationDirectory: () => ipcRenderer.invoke('filedeck:pick-dest-dir'),
  getSyncTasks: () => ipcRenderer.invoke('filedeck:get-sync-tasks'),
  retrySyncTask: (taskId: string) => ipcRenderer.invoke('filedeck:retry-sync-task', taskId),
  cancelSyncTask: (taskId: string) => ipcRenderer.invoke('filedeck:cancel-sync-task', taskId),
  clearFinishedSyncTasks: () => ipcRenderer.invoke('filedeck:clear-finished-sync-tasks'),
  onSyncUpdate: (callback: (tasks: SyncTask[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, tasks: SyncTask[]) => callback(tasks);
    ipcRenderer.on('filedeck:sync-update', listener);
    return () => {
      ipcRenderer.removeListener('filedeck:sync-update', listener);
    };
  },
  openExternalUrl: (url: string) => ipcRenderer.invoke('filedeck:open-external', url),
};

contextBridge.exposeInMainWorld('filedeck', api);
