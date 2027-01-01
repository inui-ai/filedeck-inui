import { t } from '../../shared/i18n';
import { app, shell } from 'electron';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import type { Dirent, Stats, WriteStream } from 'node:fs';
import fsPromises from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Auth, google, drive_v3 } from 'googleapis';
import { categorizeExtension, extractExtension, sanitizeFileName } from '../../shared/format';
import type {
  DriveAuthStatus,
  FileEntry,
  FolderStats,
  OperationResult,
  SyncTask,
} from '../../shared/types';
import type { ConfigStore } from './configStore';
import { SyncQueueStore } from './syncQueueStore';
import { ShortLivedCache } from './shortLivedCache';

const SCOPES = ['https://www.googleapis.com/auth/drive'];
const TASK_EMIT_INTERVAL_MS = 100;
const MAX_SYNC_TASKS = 500;
const FOLDER_MIME = 'application/vnd.google-apps.folder';

function sendOAuthResponse(
  res: http.ServerResponse,
  statusCode: number,
  title: string,
  message: string,
): void {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  });
  res.end(
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head>` +
      '<body style="font-family:system-ui;background:#141415;color:#ededed;padding:40px">' +
      `<h2>${title}</h2><p>${message}</p></body></html>`,
  );
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function normalizePathKey(targetPath: string): string {
  return process.platform === 'win32' ? targetPath.toLowerCase() : targetPath;
}

/**
 * Reserves a unique destination path while a recursive download plan is being
 * built (before any file is written to disk).
 */
function reserveUniqueDestinationPath(
  dir: string,
  rawName: string,
  isDirectory: boolean,
  reserved: Map<string, Set<string>>,
): string {
  const dirKey = normalizePathKey(path.resolve(dir));
  let used = reserved.get(dirKey);
  if (!used) {
    used = new Set<string>();
    reserved.set(dirKey, used);
  }
  const ext = isDirectory ? '' : path.extname(rawName);
  const stem = rawName.slice(0, rawName.length - ext.length);
  let candidate = path.join(dir, rawName);
  let counter = 1;
  while (fs.existsSync(candidate) || used.has(normalizePathKey(candidate))) {
    candidate = path.join(dir, `${stem} (${counter})${ext}`);
    counter += 1;
  }
  used.add(normalizePathKey(candidate));
  return candidate;
}

const GOOGLE_EXPORT_MIME: Record<string, { mimeType: string; ext: string }> = {
  'application/vnd.google-apps.document': {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ext: '.docx',
  },
  'application/vnd.google-apps.spreadsheet': {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ext: '.xlsx',
  },
  'application/vnd.google-apps.presentation': {
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ext: '.pptx',
  },
};

export class GoogleDriveService {
  private authCache = new ShortLivedCache<DriveAuthStatus>(10_000, 1);
  private quotaCache = new ShortLivedCache<{ usedBytes: number; totalBytes: number }>(10_000, 1);
  private statsRequests = new ShortLivedCache<FolderStats>(30_000, 32);
  private statsByFolder = new Map<string, { stats: FolderStats; expires: number }>();
  private statsGeneration = 0;
  private syncTasks: SyncTask[] = [];
  private listeners = new Set<(tasks: SyncTask[]) => void>();
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private lastEmitAt = 0;
  private activeCancellations = new Map<string, () => void>();
  private queueStore: SyncQueueStore;

  constructor(private configStore: ConfigStore) {
    this.queueStore = new SyncQueueStore();
    this.syncTasks = this.queueStore.load();
    try {
      // Persist interrupted-task status after loading.
      this.queueStore.save(this.syncTasks);
    } catch {
      // Queue persistence is best-effort; in-memory history still works.
    }
  }

  invalidateMetadata(): void {
    this.authCache.clear();
    this.quotaCache.clear();
    this.statsRequests.clear();
    this.statsByFolder.clear();
    this.statsGeneration += 1;
  }

  onTasksChange(listener: (tasks: SyncTask[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyTasks(): void {
    const snapshot = [...this.syncTasks];
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  /**
   * Status changes are emitted immediately; high-frequency progress updates
   * (one per file stream chunk) are throttled to avoid flooding IPC.
   */
  private emitTasks(immediate = true): void {
    if (immediate) {
      if (this.emitTimer) {
        clearTimeout(this.emitTimer);
        this.emitTimer = null;
      }
      this.lastEmitAt = Date.now();
      this.persistTasks();
      this.notifyTasks();
      return;
    }
    const elapsed = Date.now() - this.lastEmitAt;
    if (elapsed >= TASK_EMIT_INTERVAL_MS) {
      this.lastEmitAt = Date.now();
      this.notifyTasks();
      return;
    }
    if (!this.emitTimer) {
      this.emitTimer = setTimeout(() => {
        this.emitTimer = null;
        this.lastEmitAt = Date.now();
        this.notifyTasks();
      }, TASK_EMIT_INTERVAL_MS - elapsed);
    }
  }

  private persistTasks(): void {
    try {
      this.queueStore.save(this.syncTasks);
    } catch {
      // Keep working even if the queue file cannot be written.
    }
  }

  private isTaskCancelled(task: SyncTask): boolean {
    return task.status === 'cancelled';
  }

  getSyncTasks(): SyncTask[] {
    return [...this.syncTasks];
  }

  hasSavedTokens(): boolean {
    return Boolean(this.configStore.getDriveTokens());
  }

  private buildOAuthClient(redirectUri?: string) {
    const { clientId, clientSecret } = this.configStore.getDriveCredentials();
    if (!clientId || !clientSecret) {
      return null;
    }
    const client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    const savedTokens = this.configStore.getDriveTokens();
    if (savedTokens) {
      client.setCredentials(savedTokens);
    }
    client.on('tokens', (newTokens) => {
      try {
        const merged = { ...(this.configStore.getDriveTokens() ?? {}), ...newTokens };
        this.configStore.setDriveTokens(merged);
      } catch {
        // Token refresh still works in memory; persisting it failed.
      }
    });
    return client;
  }

  private getDriveClient(): drive_v3.Drive {
    const auth = this.buildOAuthClient();
    if (!auth) {
      throw new Error('Client ID & Client Secret Google belum dikonfigurasi.');
    }
    const tokens = this.configStore.getDriveTokens();
    if (!tokens) {
      throw new Error(t("Akun Google Drive belum terhubung."));
    }
    return google.drive({ version: 'v3', auth });
  }

  async getAuthStatus(): Promise<DriveAuthStatus> {
    return this.authCache.get('auth', () => this.loadAuthStatus());
  }

  private async loadAuthStatus(): Promise<DriveAuthStatus> {
    const { clientId, clientSecret } = this.configStore.getDriveCredentials();
    const configured = Boolean(clientId && clientSecret);
    const tokens = this.configStore.getDriveTokens();

    if (!configured || !tokens) {
      return {
        configured,
        connected: false,
        lastSyncedAt: this.configStore.getLastSyncedAt(),
      };
    }

    try {
      const drive = this.getDriveClient();
      const about = await drive.about.get({ fields: 'user(emailAddress, displayName)' });
      return {
        configured: true,
        connected: true,
        email: about.data.user?.emailAddress ?? undefined,
        displayName: about.data.user?.displayName ?? undefined,
        lastSyncedAt: this.configStore.getLastSyncedAt(),
      };
    } catch (error) {
      return {
        configured,
        connected: false,
        lastSyncedAt: this.configStore.getLastSyncedAt(),
        error: error instanceof Error ? error.message : t("Gagal memeriksa sesi Google Drive."),
      };
    }
  }

  async connectWithOAuth(): Promise<DriveAuthStatus> {
    const { clientId, clientSecret } = this.configStore.getDriveCredentials();
    if (!clientId || !clientSecret) {
      return {
        configured: false,
        connected: false,
        error: t("Masukkan Google Client ID dan Client Secret terlebih dahulu di Pengaturan."),
      };
    }

    const state = randomBytes(32).toString('hex');
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');

    return new Promise<DriveAuthStatus>((resolve) => {
      let settled = false;
      const server = http.createServer();

      const finish = (result: DriveAuthStatus) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (server.listening) server.close();
        resolve(result);
      };

      const timeout = setTimeout(() => {
        finish({
          configured: true,
          connected: false,
          error: t("Waktu login Google habis (3 menit). Silakan coba lagi."),
        });
      }, 180_000);

      server.on('error', (error) => {
        finish({
          configured: true,
          connected: false,
          error: t`Gagal memulai server OAuth lokal: ${error.message}`,
        });
      });

      server.on('request', async (req, res) => {
        if (!req.url) return;
        if (settled) {
          sendOAuthResponse(
            res,
            400,
            t("Login sudah selesai"),
            'Anda dapat menutup tab ini dan kembali ke FileDeck.',
          );
          return;
        }
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/oauth2callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end('Not found');
          return;
        }

        const stateParam = url.searchParams.get('state');
        if (stateParam !== state) {
          sendOAuthResponse(
            res,
            400,
            t("Permintaan login tidak valid"),
            t("Parameter state OAuth tidak cocok. Silakan kembali ke FileDeck dan coba lagi."),
          );
          finish({
            configured: true,
            connected: false,
            error: t("State OAuth tidak cocok; login ditolak."),
          });
          return;
        }

        const errParam = url.searchParams.get('error');
        const code = url.searchParams.get('code');

        if (errParam || !code) {
          sendOAuthResponse(
            res,
            400,
            t("Koneksi dibatalkan"),
            'Anda dapat menutup tab ini dan kembali ke FileDeck.',
          );
          finish({
            configured: true,
            connected: false,
            error: errParam ? t`OAuth ditolak: ${errParam}` : t("Kode otorisasi tidak diterima."),
          });
          return;
        }

        try {
          const address = server.address();
          const port = typeof address === 'object' && address ? address.port : 0;
          const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;
          const oauthClient = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
          const { tokens } = await oauthClient.getToken({
            code,
            codeVerifier,
            redirect_uri: redirectUri,
          });
          this.configStore.setDriveTokens(tokens as Record<string, unknown>);
          this.invalidateMetadata();

          sendOAuthResponse(
            res,
            200,
            t("Terhubung ke FileDeck"),
            t("Akun Google Drive berhasil terhubung. Anda dapat menutup tab ini."),
          );

          const status = await this.getAuthStatus();
          finish(status);
        } catch (error) {
          sendOAuthResponse(
            res,
            500,
            t("Gagal menukar token"),
            t("Periksa Client ID dan Client Secret Anda di Pengaturan FileDeck."),
          );
          finish({
            configured: true,
            connected: false,
            error: error instanceof Error ? error.message : t("Gagal menukar token OAuth."),
          });
        }
      });

      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        const port = typeof address === 'object' && address ? address.port : 0;
        const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;
        const oauthClient = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
        const authUrl = oauthClient.generateAuthUrl({
          access_type: 'offline',
          prompt: 'consent',
          scope: SCOPES,
          state,
          code_challenge: codeChallenge,
          code_challenge_method: Auth.CodeChallengeMethod.S256,
        });
        void shell.openExternal(authUrl).catch((error) => {
          finish({
            configured: true,
            connected: false,
            error: t`Gagal membuka browser untuk login Google: ${
              error instanceof Error ? error.message : 'kesalahan tidak diketahui'
            }`,
          });
        });
      });
    });
  }

  async disconnect(): Promise<OperationResult> {
    const tokens = this.configStore.getDriveTokens();
    if (tokens) {
      const { clientId, clientSecret } = this.configStore.getDriveCredentials();
      const revokeTarget = tokens.refresh_token ?? tokens.access_token;
      if (clientId && clientSecret && typeof revokeTarget === 'string' && revokeTarget) {
        try {
          const oauthClient = new google.auth.OAuth2(clientId, clientSecret);
          await oauthClient.revokeToken(revokeTarget);
        } catch {
          // Revocation is best-effort (for example while offline); local tokens
          // are still removed so the app forgets the connection.
        }
      }
    }
    this.configStore.setDriveTokens(undefined);
    this.invalidateMetadata();
    return { ok: true, message: t("Koneksi Google Drive diputus.") };
  }

  async getStorageQuota(): Promise<{ usedBytes: number; totalBytes: number }> {
    return this.quotaCache.get('quota', () => this.loadStorageQuota());
  }

  private async loadStorageQuota(): Promise<{ usedBytes: number; totalBytes: number }> {
    try {
      const drive = this.getDriveClient();
      const res = await drive.about.get({ fields: 'storageQuota(limit, usage)' });
      const usage = Number(res.data.storageQuota?.usage ?? 0);
      const limit = Number(res.data.storageQuota?.limit ?? 0);
      return {
        usedBytes: Number.isFinite(usage) ? usage : 0,
        totalBytes: Number.isFinite(limit) ? limit : 0,
      };
    } catch {
      return { usedBytes: 0, totalBytes: 0 };
    }
  }

  async listFiles(
    folderId = 'root',
    section: 'my_drive' | 'shared' | 'trash' = 'my_drive',
  ): Promise<FileEntry[]> {
    const drive = this.getDriveClient();
    const safeFolder = escapeDriveQuery(folderId);

    let q = `'${safeFolder}' in parents and trashed = false`;
    if (section === 'shared') {
      q =
        folderId === 'root'
          ? 'sharedWithMe = true and trashed = false'
          : `'${safeFolder}' in parents and trashed = false`;
    } else if (section === 'trash') {
      q = folderId === 'root' ? 'trashed = true' : `'${safeFolder}' in parents and trashed = true`;
    }

    const files = await this.listDriveFilesPaged(
      drive,
      q,
      'files(id, name, mimeType, size, modifiedTime, parents, webViewLink, trashed)',
      'folder,name',
    );
    return files.map((file) => {
      const isDir = file.mimeType === FOLDER_MIME;
      const name = file.name ?? 'Tanpa Nama';
      const ext = isDir ? '' : extractExtension(name);
      return {
        id: `gdrive:${file.id}`,
        name,
        path: `gdrive://${folderId}/${name}`,
        parentId: folderId,
        isDirectory: isDir,
        size: isDir ? 0 : Number(file.size ?? 0),
        modifiedAt: file.modifiedTime ?? new Date().toISOString(),
        extension: ext,
        category: categorizeExtension(ext, isDir, file.mimeType ?? undefined),
        source: 'gdrive',
        syncStatus: 'drive_only',
        driveFileId: file.id ?? undefined,
        webViewLink: file.webViewLink ?? undefined,
        mimeType: file.mimeType ?? undefined,
      };
    });
  }

  private async listDriveFilesPaged(
    drive: drive_v3.Drive,
    q: string,
    fields: string,
    orderBy?: string,
  ): Promise<drive_v3.Schema$File[]> {
    const files: drive_v3.Schema$File[] = [];
    let pageToken: string | undefined;
    do {
      const res = await drive.files.list({
        q,
        pageSize: 1000,
        pageToken,
        orderBy,
        fields: `nextPageToken, ${fields}`,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      files.push(...(res.data.files ?? []));
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
    return files;
  }

  async getFolderStats(folderId: string): Promise<FolderStats> {
    const cached = this.statsByFolder.get(folderId);
    if (cached && cached.expires > Date.now()) return { ...cached.stats };
    const generation = this.statsGeneration;
    const stats = await this.statsRequests.get(folderId, () => this.scanFolderStats(folderId, generation));
    return { ...stats };
  }

  private async scanFolderStats(folderId: string, generation: number): Promise<FolderStats> {
    const drive = this.getDriveClient();
    type Frame = { id: string; stats: FolderStats; parent?: Frame; finish?: boolean };
    const empty = (): FolderStats => ({
      fileCount: 0, folderCount: 0, sizeBytes: 0, complete: true, sizeComplete: true,
    });
    const root: Frame = { id: folderId, stats: empty() };
    const pending: Frame[] = [root];
    const seen = new Set([folderId]);
    while (pending.length > 0) {
      if (generation !== this.statsGeneration) throw new Error(t("Pemindaian diperbarui."));
      const frame = pending.pop()!;
      if (frame.finish) {
        if (this.statsByFolder.size >= 20_000) this.statsByFolder.delete(this.statsByFolder.keys().next().value!);
        this.statsByFolder.set(frame.id, { stats: { ...frame.stats }, expires: Date.now() + 30_000 });
        if (frame.parent) {
          const parent = frame.parent.stats;
          parent.fileCount += frame.stats.fileCount;
          parent.folderCount += frame.stats.folderCount;
          parent.sizeBytes += frame.stats.sizeBytes;
          parent.complete &&= frame.stats.complete;
          parent.sizeComplete &&= frame.stats.sizeComplete;
        }
        continue;
      }
      let children: drive_v3.Schema$File[];
      try {
        children = await this.listDriveFilesPaged(
          drive,
          `'${escapeDriveQuery(frame.id)}' in parents and trashed = false`,
          'files(id, mimeType, size)',
        );
      } catch (error) {
        if (frame.id === folderId) throw error;
        frame.stats.complete = false;
        frame.stats.sizeComplete = false;
        children = [];
      }
      pending.push({ ...frame, finish: true });
      for (const child of children) {
        if (!child.id) {
          frame.stats.complete = false;
          frame.stats.sizeComplete = false;
          continue;
        }
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        if (child.mimeType === FOLDER_MIME) {
          frame.stats.folderCount += 1;
          pending.push({ id: child.id, stats: empty(), parent: frame });
        } else {
          frame.stats.fileCount += 1;
          const size = child.size == null ? NaN : Number(child.size);
          if (Number.isFinite(size) && size >= 0) frame.stats.sizeBytes += size;
          else frame.stats.sizeComplete = false;
        }
      }
    }
    return root.stats;
  }

  async createFolder(parentId = 'root', name: string): Promise<OperationResult> {
    const drive = this.getDriveClient();
    const trimmed = name.trim();
    if (!trimmed) return { ok: false, message: t("Nama folder tidak boleh kosong.") };

    await drive.files.create({
      requestBody: {
        name: trimmed,
        mimeType: FOLDER_MIME,
        parents: [parentId],
      },
      fields: 'id, name',
      supportsAllDrives: true,
    });

    return { ok: true, message: t`Folder Drive "${trimmed}" dibuat.` };
  }

  private async findOrCreateDriveFolder(
    drive: drive_v3.Drive,
    name: string,
    parentId: string,
  ): Promise<string> {
    const files = await this.listDriveFilesPaged(
      drive,
      `name = '${escapeDriveQuery(name)}' and '${escapeDriveQuery(parentId)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`,
      'files(id, name, mimeType)',
    );
    const existing = files.find((file) => file.id);
    if (existing?.id) return existing.id;

    const res = await drive.files.create({
      requestBody: {
        name,
        mimeType: FOLDER_MIME,
        parents: [parentId],
      },
      fields: 'id',
      supportsAllDrives: true,
    });
    if (!res.data.id) {
      throw new Error(t`Gagal membuat folder Drive "${name}".`);
    }
    return res.data.id;
  }

  private async findExistingUploadTarget(
    drive: drive_v3.Drive,
    fileName: string,
    parentId: string,
  ): Promise<string | undefined> {
    const files = await this.listDriveFilesPaged(
      drive,
      `name = '${escapeDriveQuery(fileName)}' and '${escapeDriveQuery(parentId)}' in parents and trashed = false`,
      'files(id, name, mimeType)',
    );
    // Only replace existing binary files; Google-native docs/folders cannot be
    // overwritten with an uploaded binary stream.
    const candidate = files.find(
      (file) => file.id && !(file.mimeType ?? '').startsWith('application/vnd.google-apps.'),
    );
    return candidate?.id ?? undefined;
  }

  private createUploadTask(localPath: string, driveFolderId: string, fileName: string): SyncTask {
    return {
      id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      direction: 'upload',
      localPath,
      driveFolderId,
      progress: 0,
      status: 'queued',
      createdAt: new Date().toISOString(),
    };
  }

  private createDownloadTask(fileId: string, localPath: string, fileName: string): SyncTask {
    return {
      id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      direction: 'download',
      localPath,
      driveFolderId: fileId,
      progress: 0,
      status: 'queued',
      createdAt: new Date().toISOString(),
    };
  }

  private addTasks(tasks: SyncTask[]): void {
    for (const task of tasks) {
      this.syncTasks.unshift(task);
    }
    if (this.syncTasks.length > MAX_SYNC_TASKS) {
      this.syncTasks = this.syncTasks.slice(0, MAX_SYNC_TASKS);
    }
    this.emitTasks();
  }

  private async collectUploadTasks(
    drive: drive_v3.Drive,
    localPaths: string[],
    driveFolderId: string,
    tasks: SyncTask[],
    isRoot = true,
  ): Promise<void> {
    for (const localPath of localPaths) {
      let stat: Stats;
      try {
        stat = await fsPromises.lstat(localPath);
      } catch {
        continue;
      }
      if (stat.isSymbolicLink()) continue;
      const name = path.basename(localPath);
      if (!isRoot && name.startsWith('.')) continue;

      if (stat.isDirectory()) {
        const folderId = await this.findOrCreateDriveFolder(drive, name, driveFolderId);
        let entries: Dirent[];
        try {
          entries = await fsPromises.readdir(localPath, { withFileTypes: true });
        } catch {
          continue;
        }
        const childPaths = entries
          .filter((entry) => !entry.name.startsWith('.') && !entry.isSymbolicLink())
          .map((entry) => path.join(localPath, entry.name));
        await this.collectUploadTasks(drive, childPaths, folderId, tasks, false);
      } else if (stat.isFile()) {
        tasks.push(this.createUploadTask(localPath, driveFolderId, name));
      }
    }
  }

  private async processUploadTask(drive: drive_v3.Drive, task: SyncTask): Promise<void> {
    if (this.isTaskCancelled(task)) return;
    let fileStream: ReturnType<typeof fs.createReadStream> | undefined;
    let counter: Transform | undefined;
    try {
      task.status = 'running';
      task.progress = 10;
      delete task.error;
      this.emitTasks();

      const stat = await fsPromises.stat(task.localPath);
      if (stat.isDirectory()) throw new Error(t("Item yang diunggah bukan file."));
      const totalSize = stat.size || 1;

      const existingFileId = await this.findExistingUploadTarget(
        drive,
        task.fileName,
        task.driveFolderId,
      );
      if (this.isTaskCancelled(task)) return;

      fileStream = fs.createReadStream(task.localPath);
      let uploaded = 0;
      counter = new Transform({
        transform: (chunk: Buffer, _encoding, callback) => {
          uploaded += chunk.length;
          task.progress = Math.min(95, Math.round((uploaded / totalSize) * 100));
          this.emitTasks(false);
          callback(null, chunk);
        },
      });
      fileStream.on('error', (error) => counter?.destroy(error));
      const uploadBody = fileStream.pipe(counter);
      this.activeCancellations.set(task.id, () => {
        fileStream?.destroy();
        counter?.destroy(new Error(t("Dibatalkan oleh pengguna.")));
      });

      if (existingFileId) {
        await drive.files.update({
          fileId: existingFileId,
          media: { body: uploadBody },
          fields: 'id, name',
          supportsAllDrives: true,
        });
      } else {
        await drive.files.create({
          requestBody: {
            name: task.fileName,
            parents: [task.driveFolderId],
          },
          media: { body: uploadBody },
          fields: 'id, name',
          supportsAllDrives: true,
        });
      }

      task.progress = 100;
      task.status = 'completed';
      delete task.error;
      this.configStore.setLastSyncedAt(new Date().toISOString());
      this.emitTasks();
    } catch (error) {
      if (!this.isTaskCancelled(task)) {
        task.status = 'failed';
        task.error = error instanceof Error ? error.message : t("Gagal mengunggah file.");
        this.emitTasks();
      }
    } finally {
      fileStream?.destroy();
      counter?.destroy();
      this.activeCancellations.delete(task.id);
    }
  }

  async uploadFiles(localPaths: string[], driveFolderId = 'root'): Promise<SyncTask[]> {
    const drive = this.getDriveClient();
    const tasks: SyncTask[] = [];
    await this.collectUploadTasks(drive, localPaths, driveFolderId, tasks);
    this.addTasks(tasks);
    for (const task of tasks) {
      if (this.isTaskCancelled(task)) continue;
      await this.processUploadTask(drive, task);
    }
    return tasks;
  }

  private async collectDownloadSpecs(
    drive: drive_v3.Drive,
    fileId: string,
    destDir: string,
    specs: Array<{ fileId: string; fileName: string; localPath: string }>,
    reserved: Map<string, Set<string>>,
  ): Promise<void> {
    const metaRes = await drive.files.get({
      fileId,
      fields: 'id, name, mimeType, size',
      supportsAllDrives: true,
    });
    const meta = metaRes.data;
    const rawName = meta.name ?? `drive-file-${fileId}`;
    const mime = meta.mimeType ?? '';

    if (mime === FOLDER_MIME) {
      const safeFolderName = sanitizeFileName(rawName, `drive-folder-${fileId}`);
      const folderPath = reserveUniqueDestinationPath(destDir, safeFolderName, true, reserved);
      await fsPromises.mkdir(folderPath, { recursive: true });
      const children = await this.listDriveFilesPaged(
        drive,
        `'${escapeDriveQuery(fileId)}' in parents and trashed = false`,
        'files(id, name, mimeType, size)',
        'folder,name',
      );
      for (const child of children) {
        if (child.id) {
          await this.collectDownloadSpecs(drive, child.id, folderPath, specs, reserved);
        }
      }
      return;
    }

    if (mime.startsWith('application/vnd.google-apps.') && !GOOGLE_EXPORT_MIME[mime]) {
      // Forms, shortcuts, and other native Google types have no binary content.
      return;
    }

    const exportRule = GOOGLE_EXPORT_MIME[mime];
    const alreadyHasExt = exportRule
      ? rawName.toLowerCase().endsWith(exportRule.ext.toLowerCase())
      : false;
    const suggestedName = exportRule && !alreadyHasExt ? `${rawName}${exportRule.ext}` : rawName;
    const safeName = sanitizeFileName(suggestedName, `drive-file-${fileId}`);
    const localPath = reserveUniqueDestinationPath(destDir, safeName, false, reserved);
    specs.push({ fileId, fileName: path.basename(localPath), localPath });
  }

  private async processDownloadTask(drive: drive_v3.Drive, task: SyncTask): Promise<void> {
    if (this.isTaskCancelled(task)) return;
    let responseStream: NodeJS.ReadableStream | undefined;
    let destStream: WriteStream | undefined;
    try {
      task.status = 'running';
      task.progress = 10;
      delete task.error;
      this.emitTasks();

      const metaRes = await drive.files.get({
        fileId: task.driveFolderId,
        fields: 'id, name, mimeType, size',
        supportsAllDrives: true,
      });
      if (this.isTaskCancelled(task)) return;
      const mime = metaRes.data.mimeType ?? '';
      const exportRule = GOOGLE_EXPORT_MIME[mime];
      if (
        mime === FOLDER_MIME ||
        (mime.startsWith('application/vnd.google-apps.') && !exportRule)
      ) {
        throw new Error(t("Tipe file Google ini tidak didukung untuk diunduh."));
      }
      const totalBytes = exportRule ? 0 : Number(metaRes.data.size ?? 0);
      task.progress = exportRule ? 20 : 10;
      this.emitTasks();

      await fsPromises.mkdir(path.dirname(task.localPath), { recursive: true });
      const response = exportRule
        ? await drive.files.export(
            { fileId: task.driveFolderId, mimeType: exportRule.mimeType },
            { responseType: 'stream' },
          )
        : await drive.files.get(
            { fileId: task.driveFolderId, alt: 'media', supportsAllDrives: true },
            { responseType: 'stream' },
          );
      responseStream = response.data as NodeJS.ReadableStream;
      if (this.isTaskCancelled(task)) {
        (responseStream as unknown as { destroy?: () => void }).destroy?.();
        return;
      }

      let downloaded = 0;
      const counter = new Transform({
        transform: (chunk: Buffer, _encoding, callback) => {
          downloaded += chunk.length;
          if (totalBytes > 0) {
            task.progress = Math.min(95, Math.round((downloaded / totalBytes) * 100));
            this.emitTasks(false);
          }
          callback(null, chunk);
        },
      });
      destStream = fs.createWriteStream(task.localPath);
      this.activeCancellations.set(task.id, () => {
        (responseStream as unknown as { destroy?: () => void } | undefined)?.destroy?.();
        destStream?.destroy();
      });

      await pipeline(responseStream, counter, destStream);

      task.progress = 100;
      task.status = 'completed';
      delete task.error;
      this.configStore.setLastSyncedAt(new Date().toISOString());
      this.emitTasks();
    } catch (error) {
      try {
        await fsPromises.unlink(task.localPath);
      } catch {
        // Partial file may not exist.
      }
      if (!this.isTaskCancelled(task)) {
        task.status = 'failed';
        task.error = error instanceof Error ? error.message : t("Gagal mengunduh file.");
        this.emitTasks();
      }
    } finally {
      this.activeCancellations.delete(task.id);
    }
  }

  async downloadFiles(driveFileIds: string[], destinationDir?: string): Promise<SyncTask[]> {
    const drive = this.getDriveClient();
    const targetDir = destinationDir || app.getPath('downloads');
    await fsPromises.mkdir(targetDir, { recursive: true });
    const specs: Array<{ fileId: string; fileName: string; localPath: string }> = [];
    const reserved = new Map<string, Set<string>>();
    for (const fileId of driveFileIds) {
      await this.collectDownloadSpecs(drive, fileId, targetDir, specs, reserved);
    }
    const tasks = specs.map((spec) =>
      this.createDownloadTask(spec.fileId, spec.localPath, spec.fileName),
    );
    this.addTasks(tasks);
    for (const task of tasks) {
      if (this.isTaskCancelled(task)) continue;
      await this.processDownloadTask(drive, task);
    }
    return tasks;
  }

  private async collectChangedUploadTasks(
    drive: drive_v3.Drive,
    localDirPath: string,
    driveFolderId: string,
    tasks: SyncTask[],
  ): Promise<void> {
    const remoteFiles = await this.listDriveFilesPaged(
      drive,
      `'${escapeDriveQuery(driveFolderId)}' in parents and trashed = false`,
      'files(id, name, mimeType, size, modifiedTime)',
      'folder,name',
    );
    const remoteByName = new Map<string, drive_v3.Schema$File>();
    for (const file of remoteFiles) {
      if (file.name) remoteByName.set(file.name.toLowerCase(), file);
    }

    let entries: Dirent[];
    try {
      entries = await fsPromises.readdir(localDirPath, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(localDirPath, entry.name);
      let stat: Stats;
      try {
        stat = await fsPromises.lstat(fullPath);
      } catch {
        continue;
      }
      if (stat.isSymbolicLink()) continue;
      const match = remoteByName.get(entry.name.toLowerCase());

      if (stat.isDirectory()) {
        const childFolderId =
          match && match.mimeType === FOLDER_MIME && match.id
            ? match.id
            : await this.findOrCreateDriveFolder(drive, entry.name, driveFolderId);
        await this.collectChangedUploadTasks(drive, fullPath, childFolderId, tasks);
      } else if (stat.isFile()) {
        const remoteTime = match?.modifiedTime ? new Date(match.modifiedTime).getTime() : 0;
        const timeDiffMs = Number.isFinite(remoteTime) ? Math.abs(stat.mtimeMs - remoteTime) : 0;
        const unchanged =
          Boolean(match) &&
          match?.mimeType !== FOLDER_MIME &&
          !(match?.mimeType ?? '').startsWith('application/vnd.google-apps.') &&
          Number(match?.size ?? -1) === stat.size &&
          timeDiffMs <= 120_000;
        if (!unchanged) {
          tasks.push(this.createUploadTask(fullPath, driveFolderId, entry.name));
        }
      }
    }
  }

  async syncLocalFolderToDrive(localDirPath: string, driveFolderId?: string): Promise<SyncTask[]> {
    const drive = this.getDriveClient();
    let targetFolderId = driveFolderId ?? this.configStore.getMappedDriveFolder(localDirPath);
    if (!targetFolderId) {
      const folderName = path.basename(path.resolve(localDirPath)) || 'FileDeck';
      targetFolderId = await this.findOrCreateDriveFolder(drive, folderName, 'root');
    }
    this.configStore.setMappedDriveFolder(localDirPath, targetFolderId);

    const tasks: SyncTask[] = [];
    await this.collectChangedUploadTasks(drive, localDirPath, targetFolderId, tasks);
    if (tasks.length === 0) {
      this.configStore.setLastSyncedAt(new Date().toISOString());
      this.emitTasks();
      return [];
    }

    this.addTasks(tasks);
    for (const task of tasks) {
      if (this.isTaskCancelled(task)) continue;
      await this.processUploadTask(drive, task);
    }
    return tasks;
  }

  cancelTask(taskId: string): OperationResult {
    const task = this.syncTasks.find((item) => item.id === taskId);
    if (!task) return { ok: false, message: t("Tugas sinkronisasi tidak ditemukan.") };
    if (task.status === 'completed' || task.status === 'failed' || this.isTaskCancelled(task)) {
      return { ok: false, message: t("Tugas sudah selesai dan tidak dapat dibatalkan.") };
    }
    task.status = 'cancelled';
    task.error = t("Dibatalkan oleh pengguna.");
    const cancel = this.activeCancellations.get(task.id);
    cancel?.();
    this.emitTasks();
    return { ok: true, message: t`Tugas "${task.fileName}" dibatalkan.` };
  }

  async retryTask(taskId: string): Promise<SyncTask | null> {
    const task = this.syncTasks.find((item) => item.id === taskId);
    if (!task) return null;
    if (task.status !== 'failed' && !this.isTaskCancelled(task)) return task;

    let drive: drive_v3.Drive;
    try {
      drive = this.getDriveClient();
    } catch (error) {
      task.error = error instanceof Error ? error.message : t("Google Drive belum terhubung.");
      this.emitTasks();
      return task;
    }

    task.status = 'queued';
    task.progress = 0;
    delete task.error;
    task.createdAt = new Date().toISOString();
    this.emitTasks();

    if (task.direction === 'upload') {
      await this.processUploadTask(drive, task);
    } else {
      await this.processDownloadTask(drive, task);
    }
    return task;
  }

  clearFinishedTasks(): OperationResult {
    const before = this.syncTasks.length;
    this.syncTasks = this.syncTasks.filter(
      (task) => task.status === 'queued' || task.status === 'running',
    );
    const removed = before - this.syncTasks.length;
    this.emitTasks();
    return { ok: true, count: removed, message: t`${removed} riwayat tugas dibersihkan.` };
  }
}
