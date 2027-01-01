import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LocalFolderStatsCache } from '../electron/main/localFolderStatsCache';

let root: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'filedeck-stats-'));
  await fs.mkdir(path.join(root, 'A', 'B'), { recursive: true });
  await fs.writeFile(path.join(root, 'one.txt'), '123');
  await fs.writeFile(path.join(root, 'A', 'B', 'two.txt'), '12345');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe('local folder statistics cache', () => {
  it('shares a parent scan with concurrent and subsequent subtree requests', async () => {
    const reads = vi.spyOn(fs, 'readdir');
    const cache = new LocalFolderStatsCache();
    const [parent, child] = await Promise.all([cache.get(root), cache.get(path.join(root, 'A'))]);
    expect(parent).toEqual({ fileCount: 2, folderCount: 2, sizeBytes: 8, complete: true, sizeComplete: true });
    expect(child).toEqual({ fileCount: 1, folderCount: 1, sizeBytes: 5, complete: true, sizeComplete: true });
    await cache.get(path.join(root, 'A', 'B'));
    expect(reads).toHaveBeenCalledTimes(3);
  });

  it('refreshes results after invalidation', async () => {
    const cache = new LocalFolderStatsCache();
    await cache.get(root);
    await fs.writeFile(path.join(root, 'new.txt'), '1234');
    cache.invalidate();
    expect(await cache.get(root)).toMatchObject({ fileCount: 3, sizeBytes: 12 });
  });
});
