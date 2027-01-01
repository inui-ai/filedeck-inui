import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

const mocks = vi.hoisted(() => ({
  files: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    export: vi.fn(),
  },
  about: { get: vi.fn() },
  oauth: {
    setCredentials: vi.fn(),
    on: vi.fn(),
    generateAuthUrl: vi.fn(),
    getToken: vi.fn(),
    revokeToken: vi.fn(),
  },
}));

vi.mock('electron', () => ({
  app: { getPath: () => process.env.FILEDECK_TEST_USERDATA || '' },
  shell: { openExternal: vi.fn() },
}));

vi.mock('googleapis', () => {
  class OAuth2 {
    setCredentials = mocks.oauth.setCredentials;
    on = mocks.oauth.on;
    generateAuthUrl = mocks.oauth.generateAuthUrl;
    getToken = mocks.oauth.getToken;
    revokeToken = mocks.oauth.revokeToken;
  }
  return {
    google: {
      auth: { OAuth2 },
      drive: vi.fn(() => ({ files: mocks.files, about: mocks.about })),
    },
    Auth: { CodeChallengeMethod: { S256: 'S256' } },
  };
});

import { GoogleDriveService } from '../electron/main/gdriveService';

type ConfigStoreLike = ConstructorParameters<typeof GoogleDriveService>[0];

function createConfigStore(): ConfigStoreLike {
  const mapped = new Map<string, string>();
  let lastSyncedAt: string | undefined;
  const store = {
    getDriveCredentials: () => ({ clientId: 'client-id', clientSecret: 'client-secret' }),
    getDriveTokens: () => ({ access_token: 'access-token', refresh_token: 'refresh-token' }),
    setDriveTokens: vi.fn(),
    getLastSyncedAt: () => lastSyncedAt,
    setLastSyncedAt: (iso: string) => {
      lastSyncedAt = iso;
    },
    getMappedDriveFolder: (dir: string) => mapped.get(path.resolve(dir).toLowerCase()),
    setMappedDriveFolder: (dir: string, id: string) => {
      const key = path.resolve(dir).toLowerCase();
      if (!id || id === 'root') mapped.delete(key);
      else mapped.set(key, id);
    },
  };
  return store as unknown as ConfigStoreLike;
}

async function consumeStream(body: unknown): Promise<number> {
  let bytes = 0;
  if (body && typeof (body as AsyncIterable<unknown>)[Symbol.asyncIterator] === 'function') {
    for await (const chunk of body as AsyncIterable<unknown>) {
      bytes += chunk instanceof Buffer ? chunk.length : Buffer.byteLength(String(chunk));
    }
  }
  return bytes;
}

let tempRoot: string;
let service: GoogleDriveService;
let configStore: ConfigStoreLike;

beforeEach(() => {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'filedeck-gdrive-'));
  process.env.FILEDECK_TEST_USERDATA = tempRoot;
  vi.clearAllMocks();
  mocks.files.list.mockReset().mockResolvedValue({ data: { files: [] } });
  mocks.files.get.mockReset();
  mocks.files.create.mockReset().mockResolvedValue({ data: { id: 'created-id' } });
  mocks.files.update.mockReset().mockResolvedValue({ data: { id: 'updated-id' } });
  mocks.files.export.mockReset();
  mocks.oauth.on.mockImplementation(() => undefined);
  configStore = createConfigStore();
  service = new GoogleDriveService(configStore);
});

afterEach(() => {
  delete process.env.FILEDECK_TEST_USERDATA;
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

describe('GoogleDriveService', () => {
  it('counts nested Drive contents across pages and marks unknown sizes', async () => {
    mocks.files.list.mockImplementation(async (params: { q: string; pageToken?: string }) => {
      if (params.q.includes("'sub' in parents")) {
        return { data: { files: [{ id: 'doc', mimeType: 'application/vnd.google-apps.document' }] } };
      }
      if (params.pageToken === 'next') {
        return { data: { files: [{ id: 'file', mimeType: 'text/plain', size: '7' }] } };
      }
      return { data: {
        files: [{ id: 'sub', mimeType: 'application/vnd.google-apps.folder' }],
        nextPageToken: 'next',
      } };
    });

    expect(await service.getFolderStats('parent')).toEqual({
      fileCount: 2, folderCount: 1, sizeBytes: 7, complete: true, sizeComplete: false,
    });
    const calls = mocks.files.list.mock.calls.length;
    expect(await service.getFolderStats('sub')).toMatchObject({ fileCount: 1, folderCount: 0 });
    expect(mocks.files.list).toHaveBeenCalledTimes(calls);
    service.invalidateMetadata();
    await service.getFolderStats('sub');
    expect(mocks.files.list.mock.calls.length).toBeGreaterThan(calls);
  });

  it('paginates Drive listings and escapes folder ids in queries', async () => {
    mocks.files.list
      .mockResolvedValueOnce({
        data: {
          files: [
            {
              id: 'f1',
              name: 'a.pdf',
              mimeType: 'application/pdf',
              size: '10',
              modifiedTime: '2027-01-01T00:00:00.000Z',
            },
          ],
          nextPageToken: 'page-2',
        },
      })
      .mockResolvedValueOnce({
        data: {
          files: [{ id: 'f2', name: 'Folder', mimeType: 'application/vnd.google-apps.folder' }],
        },
      });

    const entries = await service.listFiles("folder'1", 'my_drive');

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      id: 'gdrive:f1',
      name: 'a.pdf',
      isDirectory: false,
      category: 'documents',
      driveFileId: 'f1',
    });
    expect(entries[1]).toMatchObject({ name: 'Folder', isDirectory: true, category: 'other' });
    expect(mocks.files.list).toHaveBeenCalledTimes(2);
    const firstParams = mocks.files.list.mock.calls[0][0];
    expect(firstParams.q).toBe("'folder\\'1' in parents and trashed = false");
    expect(firstParams.supportsAllDrives).toBe(true);
    expect(mocks.files.list.mock.calls[1][0].pageToken).toBe('page-2');
  });

  it('updates an existing Drive file with the same name instead of duplicating it', async () => {
    const uploadDir = path.join(tempRoot, 'upload');
    fs.mkdirSync(uploadDir);
    const filePath = path.join(uploadDir, 'laporan.txt');
    fs.writeFileSync(filePath, 'hello');

    mocks.files.list.mockResolvedValue({
      data: {
        files: [{ id: 'existing-id', name: 'laporan.txt', mimeType: 'text/plain' }],
      },
    });
    mocks.files.update.mockImplementation(async (params: { media?: { body?: unknown } }) => {
      await consumeStream(params.media?.body);
      return { data: { id: 'existing-id' } };
    });

    const tasks = await service.uploadFiles([filePath], 'root');

    expect(tasks).toHaveLength(1);
    expect(tasks[0].status).toBe('completed');
    expect(tasks[0].progress).toBe(100);
    expect(mocks.files.update).toHaveBeenCalledTimes(1);
    expect(mocks.files.update.mock.calls[0][0].fileId).toBe('existing-id');
    expect(mocks.files.create).not.toHaveBeenCalled();
  });

  it('uploads folders recursively and creates nested Drive folders', async () => {
    const rootDir = path.join(tempRoot, 'Proyek');
    const subDir = path.join(rootDir, 'sub');
    fs.mkdirSync(subDir, { recursive: true });
    fs.writeFileSync(path.join(rootDir, 'a.txt'), 'a');
    fs.writeFileSync(path.join(subDir, 'b.txt'), 'bb');

    let folderCounter = 0;
    mocks.files.create.mockImplementation(
      async (params: {
        requestBody?: { mimeType?: string; name?: string };
        media?: { body?: unknown };
      }) => {
        if (params.media?.body) await consumeStream(params.media.body);
        if (params.requestBody?.mimeType === 'application/vnd.google-apps.folder') {
          folderCounter += 1;
          return { data: { id: `folder-${folderCounter}` } };
        }
        return { data: { id: `file-${params.requestBody?.name ?? 'unknown'}` } };
      },
    );

    const tasks = await service.uploadFiles([rootDir], 'root');

    expect(tasks).toHaveLength(2);
    expect(tasks.every((task) => task.status === 'completed')).toBe(true);
    const folderCreates = mocks.files.create.mock.calls.filter(
      (call) => call[0].requestBody?.mimeType === 'application/vnd.google-apps.folder',
    );
    expect(folderCreates).toHaveLength(2);
    expect(folderCreates.map((call) => call[0].requestBody.name)).toEqual(
      expect.arrayContaining(['Proyek', 'sub']),
    );
  });

  it('downloads a folder recursively, sanitizes names, and avoids overwriting', async () => {
    const dest = path.join(tempRoot, 'downloads');
    fs.mkdirSync(dest);

    const folderMeta = {
      id: 'folder-1',
      name: 'Folder:Bad?',
      mimeType: 'application/vnd.google-apps.folder',
    };
    const subMeta = { id: 'sub-1', name: 'Sub', mimeType: 'application/vnd.google-apps.folder' };
    const f1Meta = { id: 'f1', name: 'bad:name?.txt', mimeType: 'text/plain', size: '5' };
    const f1bMeta = { id: 'f1b', name: 'bad_name_.txt', mimeType: 'text/plain', size: '5' };
    const f2Meta = { id: 'f2', name: 'deep.txt', mimeType: 'text/plain', size: '5' };

    mocks.files.get.mockImplementation(async (params: { fileId: string; alt?: string }) => {
      if (params.alt === 'media') return { data: Readable.from(['hello']) };
      const metas: Record<string, unknown> = {
        'folder-1': folderMeta,
        'sub-1': subMeta,
        f1: f1Meta,
        f1b: f1bMeta,
        f2: f2Meta,
      };
      return { data: metas[params.fileId] };
    });
    mocks.files.list.mockImplementation(async (params: { q?: string }) => {
      if (params.q?.includes("'folder-1' in parents")) {
        return { data: { files: [f1Meta, f1bMeta, subMeta] } };
      }
      if (params.q?.includes("'sub-1' in parents")) {
        return { data: { files: [f2Meta] } };
      }
      return { data: { files: [] } };
    });

    const tasks = await service.downloadFiles(['folder-1'], dest);

    expect(tasks).toHaveLength(3);
    expect(tasks.every((task) => task.status === 'completed')).toBe(true);
    const firstTask = tasks.find((task) => task.fileName === 'bad_name_.txt');
    expect(firstTask).toBeDefined();
    expect(firstTask!.localPath).toBe(path.join(dest, 'Folder_Bad_', 'bad_name_.txt'));
    expect(fs.readFileSync(firstTask!.localPath, 'utf8')).toBe('hello');
    const rewrittenTask = tasks.find((task) => task.fileName === 'bad_name_ (1).txt');
    expect(rewrittenTask).toBeDefined();
    expect(rewrittenTask!.localPath).toBe(
      path.join(dest, 'Folder_Bad_', 'bad_name_ (1).txt'),
    );
    expect(fs.readFileSync(rewrittenTask!.localPath, 'utf8')).toBe('hello');
    const deepTask = tasks.find((task) => task.fileName === 'deep.txt');
    expect(deepTask).toBeDefined();
    expect(deepTask!.localPath).toBe(path.join(dest, 'Folder_Bad_', 'Sub', 'deep.txt'));
    expect(fs.readFileSync(deepTask!.localPath, 'utf8')).toBe('hello');
  });

  it('persists failed tasks across restarts and supports retry and clearing history', async () => {
    const dir = path.join(tempRoot, 'retry');
    fs.mkdirSync(dir);
    const filePath = path.join(dir, 'retry.txt');
    fs.writeFileSync(filePath, 'retry');

    let shouldFail = true;
    mocks.files.create.mockImplementation(async (params: { media?: { body?: unknown } }) => {
      if (params.media?.body) await consumeStream(params.media.body);
      if (shouldFail) {
        shouldFail = false;
        throw new Error('upload failed');
      }
      return { data: { id: 'file-id' } };
    });

    const tasks = await service.uploadFiles([filePath], 'root');
    expect(tasks[0].status).toBe('failed');
    expect(tasks[0].error).toContain('upload failed');

    const restarted = new GoogleDriveService(configStore);
    const loaded = restarted.getSyncTasks();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ id: tasks[0].id, status: 'failed' });

    const retried = await restarted.retryTask(tasks[0].id);
    expect(retried?.status).toBe('completed');
    expect(restarted.getSyncTasks()[0].progress).toBe(100);

    const clear = restarted.clearFinishedTasks();
    expect(clear.ok).toBe(true);
    expect(restarted.getSyncTasks()).toHaveLength(0);
  });
});
