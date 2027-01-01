export type FileSource = 'local' | 'gdrive' | 'both';

export type SyncStatus =
  | 'synced'
  | 'local_only'
  | 'drive_only'
  | 'modified'
  | 'queued'
  | 'error';

export type FileCategory =
  | 'documents'
  | 'media'
  | 'archives'
  | 'installers'
  | 'code'
  | 'other';

export interface FileEntry {
  id: string;
  name: string;
  path: string;
  parentId?: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  extension: string;
  category: FileCategory;
  source: FileSource;
  syncStatus: SyncStatus;
  driveFileId?: string;
  webViewLink?: string;
  mimeType?: string;
  childCount?: number;
}

export interface RootFolder {
  id: string;
  label: string;
  path: string;
  kind: 'local' | 'gdrive';
  itemCount: number;
  totalSize: number;
  pinned?: boolean;
  lastSyncedAt?: string;
  syncStatus?: 'synced' | 'pending' | 'local_only' | 'cloud';
}

/** Recursive contents, excluding the folder itself. */
export interface FolderStats {
  fileCount: number;
  folderCount: number;
  sizeBytes: number;
  complete: boolean;
  sizeComplete: boolean;
}

export type FolderStatsTarget =
  | { source: 'local'; path: string }
  | { source: 'gdrive'; folderId: string };

export interface CategoryUsage {
  category: FileCategory;
  label: string;
  localBytes: number;
  driveBytes: number;
}

export interface StorageSummary {
  localUsedBytes: number;
  localTotalBytes: number;
  driveUsedBytes: number;
  driveTotalBytes: number;
  categories: CategoryUsage[];
  updatedAt: string;
}

export interface SyncTask {
  id: string;
  fileName: string;
  direction: 'upload' | 'download';
  localPath: string;
  driveFolderId: string;
  progress: number;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  createdAt: string;
  error?: string;
}

export interface OrganizeSuggestion {
  sourcePath: string;
  fileName: string;
  category: FileCategory;
  targetFolderName: string;
  targetPath: string;
  size: number;
}

export interface DriveAuthStatus {
  configured: boolean;
  connected: boolean;
  email?: string;
  displayName?: string;
  lastSyncedAt?: string;
  error?: string;
}

export interface DriveCredentialsInput {
  clientId: string;
  clientSecret: string;
}

export interface OperationResult {
  ok: boolean;
  message?: string;
  count?: number;
}

export type LocalHistoryAction = 'create' | 'rename' | 'move' | 'organize';

export interface LocalHistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoAction?: LocalHistoryAction;
  redoAction?: LocalHistoryAction;
}

export interface FileDeckApi {
  setLanguage: (language: 'id' | 'en') => Promise<void>;
  getRoots: () => Promise<RootFolder[]>;
  invalidateLocalCaches: () => Promise<void>;
  getFolderStats: (target: FolderStatsTarget) => Promise<FolderStats>;
  addLocalRoot: () => Promise<RootFolder | null>;
  removeLocalRoot: (rootId: string) => Promise<OperationResult>;
  listLocalFiles: (dirPath: string) => Promise<FileEntry[]>;
  searchFiles: (query: string, rootPath?: string) => Promise<FileEntry[]>;
  createLocalFolder: (parentPath: string, name: string) => Promise<OperationResult>;
  renameLocalItem: (targetPath: string, newName: string) => Promise<OperationResult>;
  moveLocalItems: (sourcePaths: string[], destinationDir: string) => Promise<OperationResult>;
  trashLocalItems: (targetPaths: string[]) => Promise<OperationResult>;
  openRecycleBin: () => Promise<OperationResult>;
  openLocalItem: (targetPath: string) => Promise<OperationResult>;
  revealInExplorer: (targetPath: string) => Promise<OperationResult>;
  previewOrganize: (dirPath: string) => Promise<OrganizeSuggestion[]>;
  applyOrganize: (suggestions: OrganizeSuggestion[]) => Promise<OperationResult>;
  getLocalHistory: () => Promise<LocalHistoryState>;
  undoLocal: () => Promise<OperationResult>;
  redoLocal: () => Promise<OperationResult>;
  onLocalHistoryChange: (callback: (state: LocalHistoryState) => void) => () => void;
  getStorageSummary: (activeLocalPath?: string) => Promise<StorageSummary>;

  getDriveAuthStatus: () => Promise<DriveAuthStatus>;
  saveDriveCredentials: (creds: DriveCredentialsInput) => Promise<OperationResult>;
  connectGoogleDrive: () => Promise<DriveAuthStatus>;
  disconnectGoogleDrive: () => Promise<OperationResult>;
  listDriveFiles: (folderId?: string, section?: 'my_drive' | 'shared' | 'trash') => Promise<FileEntry[]>;
  createDriveFolder: (parentId: string, name: string) => Promise<OperationResult>;
  uploadToDrive: (localPaths: string[], driveFolderId?: string) => Promise<SyncTask[]>;
  downloadFromDrive: (driveFileIds: string[], destinationDir?: string) => Promise<SyncTask[]>;
  syncLocalFolderToDrive: (localDirPath: string, driveFolderId?: string) => Promise<SyncTask[]>;
  pickDestinationDirectory: () => Promise<string | null>;
  getSyncTasks: () => Promise<SyncTask[]>;
  retrySyncTask: (taskId: string) => Promise<SyncTask | null>;
  cancelSyncTask: (taskId: string) => Promise<OperationResult>;
  clearFinishedSyncTasks: () => Promise<OperationResult>;
  onSyncUpdate: (callback: (tasks: SyncTask[]) => void) => () => void;
  openExternalUrl: (url: string) => Promise<void>;
}
