import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const state = vi.hoisted(() => ({
  userDataDir: '',
  specialDirs: {} as Record<string, string>,
}));

vi.mock('electron', () => ({
  app: {
    getPath: (key: string) => {
      if (key === 'userData') return state.userDataDir;
      return state.specialDirs[key] ?? '';
    },
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plain: string) => Buffer.from(`sealed:${plain}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const text = buf.toString('utf8');
      if (!text.startsWith('sealed:')) throw new Error('invalid payload');
      return text.slice('sealed:'.length);
    },
  },
  shell: {
    trashItem: vi.fn(async () => undefined),
    openPath: vi.fn(async () => ''),
    showItemInFolder: vi.fn(),
  },
}));

import { ConfigStore } from '../electron/main/configStore';
import { LocalFsService, isPathWithinRoots } from '../electron/main/localFs';

let tempRoot: string;
let docsDir: string;
let downloadsDir: string;

beforeEach(() => {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'filedeck-localfs-'));
  state.userDataDir = path.join(tempRoot, 'userdata');
  docsDir = path.join(tempRoot, 'Documents');
  downloadsDir = path.join(tempRoot, 'Downloads');
  fs.mkdirSync(state.userDataDir, { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });
  fs.mkdirSync(downloadsDir, { recursive: true });
  state.specialDirs = {
    home: tempRoot,
    desktop: path.join(tempRoot, 'MissingDesktop'),
    documents: docsDir,
    downloads: downloadsDir,
    pictures: path.join(tempRoot, 'MissingPictures'),
  };
});

afterEach(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

describe('isPathWithinRoots', () => {
  it('accepts exact roots and nested descendants, rejecting sibling prefixes and external junctions', () => {
    expect(isPathWithinRoots(docsDir, [docsDir])).toBe(true);
    expect(isPathWithinRoots(path.join(docsDir, 'sub', 'a.txt'), [docsDir])).toBe(true);
    expect(isPathWithinRoots(`${docsDir}Backup`, [docsDir])).toBe(false);
    expect(isPathWithinRoots(path.join(docsDir, '..', 'Downloads'), [docsDir])).toBe(false);

    const outsideDir = path.join(tempRoot, 'OutsideSecret');
    fs.mkdirSync(outsideDir);
    const junctionPath = path.join(docsDir, 'link-outside');
    fs.symlinkSync(outsideDir, junctionPath, process.platform === 'win32' ? 'junction' : 'dir');
    expect(isPathWithinRoots(junctionPath, [docsDir])).toBe(false);
    expect(isPathWithinRoots(path.join(junctionPath, 'secret.txt'), [docsDir])).toBe(false);
  });
});

describe('ConfigStore', () => {
  it('persists custom roots, removed defaults, and encrypted Drive secrets', () => {
    const store = new ConfigStore();
    const customDir = path.join(tempRoot, 'Projects');
    fs.mkdirSync(customDir);

    store.addCustomRoot({ id: 'custom-1', label: 'Projects', path: customDir, pinned: true });
    store.removeRoot('default-downloads');
    store.setDriveCredentials('client-id-123', 'secret-456');
    store.setDriveTokens({ access_token: 'tok-1', refresh_token: 'ref-1' });

    const reloaded = new ConfigStore();
    expect(reloaded.getCustomRoots()).toHaveLength(1);
    expect(reloaded.getRemovedDefaultIds().has('default-downloads')).toBe(true);
    expect(reloaded.getDriveCredentials()).toEqual({
      clientId: 'client-id-123',
      clientSecret: 'secret-456',
    });
    expect(reloaded.getDriveTokens()).toEqual({
      access_token: 'tok-1',
      refresh_token: 'ref-1',
    });

    const rawConfig = JSON.parse(
      fs.readFileSync(path.join(state.userDataDir, 'filedeck-config.json'), 'utf8'),
    ) as { drive: { clientSecretEnc: string; tokensEnc: string } };
    expect(rawConfig.drive.clientSecretEnc.startsWith('enc:')).toBe(true);
    expect(rawConfig.drive.tokensEnc.startsWith('enc:')).toBe(true);
  });
});

describe('LocalFsService', () => {
  it('counts files and folders recursively and sums their file sizes', async () => {
    const nested = path.join(docsDir, 'A', 'B');
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(docsDir, '.notes'), '123');
    fs.writeFileSync(path.join(nested, 'deep.txt'), '12345');
    const service = new LocalFsService(new ConfigStore());

    expect(await service.getFolderStats(docsDir)).toEqual({
      fileCount: 2, folderCount: 2, sizeBytes: 8, complete: true, sizeComplete: true,
    });
    expect(await service.getFolderStats(nested)).toEqual({
      fileCount: 1, folderCount: 0, sizeBytes: 5, complete: true, sizeComplete: true,
    });
  });

  it('matches root summary item counts with directory listings including dotfiles', async () => {
    fs.writeFileSync(path.join(docsDir, '.env'), 'KEY=1');
    fs.writeFileSync(path.join(docsDir, 'notes.md'), '# hello');
    fs.mkdirSync(path.join(docsDir, 'Subfolder'));

    const store = new ConfigStore();
    const service = new LocalFsService(store);

    const summaries = await service.getRootSummaries();
    const docsSummary = summaries.find((r) => r.id === 'default-documents');
    const listed = await service.listDirectory(docsDir);

    expect(docsSummary?.itemCount).toBe(3);
    expect(listed).toHaveLength(3);
  });

  it('computes recursive folder sizes and category totals across subfolders', async () => {
    const nested = path.join(docsDir, 'Arsip', '2026');
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(docsDir, 'ringkas.pdf'), '12345');
    fs.writeFileSync(path.join(nested, 'laporan.docx'), '1234567890');
    fs.writeFileSync(path.join(nested, 'foto.png'), '123456');

    const store = new ConfigStore();
    const service = new LocalFsService(store);

    const summaries = await service.getRootSummaries();
    const docsSummary = summaries.find((r) => r.id === 'default-documents');
    expect(docsSummary?.totalSize).toBe(5 + 10 + 6);

    const usage = await service.getDiskAndCategoryUsage(docsDir);
    const docsCat = usage.categories.find((c) => c.category === 'documents');
    const mediaCat = usage.categories.find((c) => c.category === 'media');
    expect(docsCat?.localBytes).toBe(15);
    expect(mediaCat?.localBytes).toBe(6);
  });

  it('creates folders, renames items, and organizes files by category', async () => {
    fs.writeFileSync(path.join(downloadsDir, 'invoice.pdf'), 'pdf');
    fs.writeFileSync(path.join(downloadsDir, 'photo.png'), 'png');
    fs.writeFileSync(path.join(downloadsDir, 'archive.zip'), 'zip');

    const store = new ConfigStore();
    const service = new LocalFsService(store);

    const created = await service.createFolder(downloadsDir, 'Kerja');
    expect(created.ok).toBe(true);
    expect(fs.existsSync(path.join(downloadsDir, 'Kerja'))).toBe(true);

    const renamed = await service.renameItem(path.join(downloadsDir, 'invoice.pdf'), 'tagihan.pdf');
    expect(renamed.ok).toBe(true);
    expect(fs.existsSync(path.join(downloadsDir, 'tagihan.pdf'))).toBe(true);

    const suggestions = await service.previewOrganize(downloadsDir);
    expect(suggestions.map((s) => s.targetFolderName).sort()).toEqual([
      'Arsip',
      'Dokumen',
      'Media',
    ]);

    const applied = await service.applyOrganize(suggestions);
    expect(applied.ok).toBe(true);
    expect(applied.count).toBe(3);
    expect(fs.existsSync(path.join(downloadsDir, 'Dokumen', 'tagihan.pdf'))).toBe(true);
    expect(fs.existsSync(path.join(downloadsDir, 'Media', 'photo.png'))).toBe(true);
    expect(fs.existsSync(path.join(downloadsDir, 'Arsip', 'archive.zip'))).toBe(true);
  });
});
