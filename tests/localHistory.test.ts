import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const fixture = vi.hoisted(() => ({ root: '' }));
vi.mock('electron', () => ({
  app: { getPath: () => fixture.root },
  shell: { trashItem: vi.fn(async () => undefined) },
}));

import { LocalFsService } from '../electron/main/localFs';
import type { ConfigStore } from '../electron/main/configStore';

let service: LocalFsService;

beforeEach(async () => {
  fixture.root = await fs.mkdtemp(path.join(os.tmpdir(), 'filedeck-history-'));
  const config = {
    getRemovedDefaultIds: () => new Set<string>(),
    getCustomRoots: () => [],
  } as unknown as ConfigStore;
  service = new LocalFsService(config);
});

afterEach(async () => {
  await fs.rm(fixture.root, { recursive: true, force: true });
});

const at = (...parts: string[]) => path.join(fixture.root, ...parts);
const present = async (target: string) => fs.access(target).then(() => true, () => false);

describe('local action history', () => {
  it('undoes and redoes a rename, and drops redo after a new edit', async () => {
    await fs.writeFile(at('a.txt'), 'hello');
    await service.renameItem(at('a.txt'), 'b.txt');
    expect(service.history.state()).toMatchObject({ canUndo: true, canRedo: false, undoAction: 'rename' });
    expect((await service.history.undo()).ok).toBe(true);
    expect(await fs.readFile(at('a.txt'), 'utf8')).toBe('hello');
    expect((await service.history.redo()).ok).toBe(true);
    expect(await present(at('b.txt'))).toBe(true);
    await service.history.undo();
    await service.createFolder(fixture.root, 'New');
    expect(service.history.state().canRedo).toBe(false);
  });

  it('preserves existing files on rename or undo conflicts', async () => {
    await fs.writeFile(at('a.txt'), 'original');
    await fs.writeFile(at('b.txt'), 'other');
    expect((await service.renameItem(at('a.txt'), 'b.txt')).ok).toBe(false);
    await service.renameItem(at('a.txt'), 'c.txt');
    await fs.writeFile(at('a.txt'), 'replacement');
    expect((await service.history.undo()).ok).toBe(false);
    expect(await fs.readFile(at('a.txt'), 'utf8')).toBe('replacement');
    expect(await fs.readFile(at('c.txt'), 'utf8')).toBe('original');
    expect(service.history.state()).toMatchObject({ canUndo: true, canRedo: false });
  });

  it('refuses to undo a modified file', async () => {
    await fs.writeFile(at('a.txt'), 'original');
    await service.renameItem(at('a.txt'), 'b.txt');
    await fs.writeFile(at('b.txt'), 'changed content');
    expect((await service.history.undo()).ok).toBe(false);
    expect(await fs.readFile(at('b.txt'), 'utf8')).toBe('changed content');
  });

  it('only removes an empty folder when undoing creation', async () => {
    await service.createFolder(fixture.root, 'New');
    await fs.writeFile(at('New', 'keep.txt'), 'keep');
    expect((await service.history.undo()).ok).toBe(false);
    expect(await fs.readFile(at('New', 'keep.txt'), 'utf8')).toBe('keep');
    await fs.unlink(at('New', 'keep.txt'));
    expect((await service.history.undo()).ok).toBe(true);
    expect(await present(at('New'))).toBe(false);
    expect((await service.history.redo()).ok).toBe(true);
    expect(await present(at('New'))).toBe(true);
  });

  it('uses the actual collision-safe destination when moving files', async () => {
    await fs.mkdir(at('dest'));
    await fs.writeFile(at('a.txt'), 'original');
    await fs.writeFile(at('dest', 'a.txt'), 'existing');
    await service.moveItems([at('a.txt')], at('dest'));
    expect(await fs.readFile(at('dest', 'a (1).txt'), 'utf8')).toBe('original');
    expect((await service.history.undo()).ok).toBe(true);
    expect(await fs.readFile(at('a.txt'), 'utf8')).toBe('original');
    expect(await fs.readFile(at('dest', 'a.txt'), 'utf8')).toBe('existing');
    expect((await service.history.redo()).ok).toBe(true);
    expect(await present(at('dest', 'a (1).txt'))).toBe(true);
  });

  it('can resume a partially blocked batch undo and redo it', async () => {
    await fs.mkdir(at('dest'));
    await fs.writeFile(at('a.txt'), 'a');
    await fs.writeFile(at('b.txt'), 'b');
    await service.moveItems([at('a.txt'), at('b.txt')], at('dest'));
    await fs.writeFile(at('a.txt'), 'occupied');
    expect((await service.history.undo()).ok).toBe(false);
    expect(await present(at('b.txt'))).toBe(true);
    expect(service.history.state()).toMatchObject({ canUndo: true, canRedo: true });
    await fs.unlink(at('a.txt'));
    expect((await service.history.undo()).ok).toBe(true);
    expect((await service.history.redo()).ok).toBe(true);
    expect(await present(at('dest', 'a.txt'))).toBe(true);
    expect(await present(at('dest', 'b.txt'))).toBe(true);
  });

  it('undoes organization and removes only the directories it created', async () => {
    await fs.writeFile(at('a.txt'), 'a');
    await fs.writeFile(at('b.png'), 'b');
    await fs.mkdir(at('Media'));
    const suggestions = await service.previewOrganize(fixture.root);
    await service.applyOrganize(suggestions);
    expect((await service.history.undo()).ok).toBe(true);
    expect(await present(at('Dokumen'))).toBe(false);
    expect(await present(at('Media'))).toBe(true);
    expect(await present(at('a.txt'))).toBe(true);
    expect(await present(at('b.png'))).toBe(true);
    expect((await service.history.redo()).ok).toBe(true);
    expect(await present(at('Dokumen', 'a.txt'))).toBe(true);
  });

  it('clears history when an item is sent to the Recycle Bin', async () => {
    await fs.writeFile(at('a.txt'), 'a');
    await service.renameItem(at('a.txt'), 'b.txt');
    await service.trashItems([at('b.txt')]);
    expect(service.history.state()).toMatchObject({ canUndo: false, canRedo: false });
  });
});
