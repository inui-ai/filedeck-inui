import { t } from '../../shared/i18n';
import { app, shell } from 'electron';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import {
  CATEGORY_LABELS,
  ORGANIZE_FOLDER_NAMES,
  categorizeExtension,
  extractExtension,
} from '../../shared/format';
import type {
  CategoryUsage,
  FileCategory,
  FileEntry,
  FolderStats,
  OperationResult,
  OrganizeSuggestion,
  RootFolder,
} from '../../shared/types';
import type { ConfigStore } from './configStore';
import { LocalFolderStatsCache } from './localFolderStatsCache';
import { ShortLivedCache } from './shortLivedCache';
import { LocalHistory } from './localHistory';

type LocalStorageUsage = {
  localUsedBytes: number;
  localTotalBytes: number;
  categories: CategoryUsage[];
};

function resolveRealOrAncestor(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  const tail: string[] = [];
  let cursor = resolved;
  while (true) {
    if (fsSync.existsSync(cursor)) {
      try {
        const real = fsSync.realpathSync.native(cursor);
        return tail.length === 0 ? real : path.join(real, ...tail.reverse());
      } catch {
        return resolved;
      }
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) return resolved;
    tail.push(path.basename(cursor));
    cursor = parent;
  }
}

export function isPathWithinRoots(targetPath: string, allowedRoots: string[]): boolean {
  const resolvedTarget = resolveRealOrAncestor(targetPath).toLowerCase();
  return allowedRoots.some((root) => {
    const resolvedRoot = resolveRealOrAncestor(root).toLowerCase();
    return (
      resolvedTarget === resolvedRoot ||
      resolvedTarget.startsWith(
        resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`,
      )
    );
  });
}

export class LocalFsService {
  private pickedDestinations = new Set<string>();
  private folderStatsCache = new LocalFolderStatsCache();
  private rootCache = new ShortLivedCache<RootFolder[]>(5_000, 1);
  private usageCache = new ShortLivedCache<LocalStorageUsage>(5_000);

  readonly history: LocalHistory;

  constructor(private configStore: ConfigStore) {
    this.history = new LocalHistory(
      (target) => { this.assertSafeDestination(path.dirname(target)); },
      (from, to) => this.moveWithCrossDeviceFallback(from, to),
    );
  }

  invalidateLocalCaches(): void {
    this.folderStatsCache.invalidate();
    this.rootCache.clear();
    this.usageCache.clear();
  }

  allowPickedDestination(dirPath: string): void {
    this.pickedDestinations.add(path.resolve(dirPath));
  }

  getDefaultRoots(): Array<{ id: string; label: string; path: string }> {
    const candidates: Array<{ id: string; label: string; key: 'desktop' | 'documents' | 'downloads' | 'pictures' }> = [
      { id: 'default-desktop', label: 'Desktop', key: 'desktop' },
      { id: 'default-documents', label: 'Documents', key: 'documents' },
      { id: 'default-downloads', label: 'Downloads', key: 'downloads' },
      { id: 'default-pictures', label: 'Pictures', key: 'pictures' },
    ];
    const removed = this.configStore.getRemovedDefaultIds();
    const result: Array<{ id: string; label: string; path: string }> = [];

    for (const item of candidates) {
      if (removed.has(item.id)) continue;
      try {
        const dirPath = app.getPath(item.key);
        if (fsSync.existsSync(dirPath)) {
          result.push({ id: item.id, label: item.label, path: dirPath });
        }
      } catch {
        // Ignore unavailable special folder
      }
    }
    return result;
  }

  getAllowedRootPaths(): string[] {
    const defaults = this.getDefaultRoots().map((r) => r.path);
    const custom = this.configStore.getCustomRoots().map((r) => r.path);
    return [...new Set([...defaults, ...custom])];
  }

  assertSafePath(targetPath: string): string {
    const resolved = path.resolve(targetPath);
    const roots = this.getAllowedRootPaths();
    if (!isPathWithinRoots(resolved, roots)) {
      throw new Error(t`Akses path di luar folder terdaftar tidak diizinkan: ${resolved}`);
    }
    return resolved;
  }

  assertSafeDestination(dirPath: string): string {
    const resolved = path.resolve(dirPath);
    const allowedAll = [...this.getAllowedRootPaths(), ...this.pickedDestinations];
    if (!isPathWithinRoots(resolved, allowedAll)) {
      throw new Error(t`Folder tujuan belum diizinkan: ${resolved}`);
    }
    return resolved;
  }

  async getRootSummaries(): Promise<RootFolder[]> {
    return this.rootCache.get('roots', () => this.buildRootSummaries());
  }

  private async buildRootSummaries(): Promise<RootFolder[]> {
    const defaults = this.getDefaultRoots();
    const custom = this.configStore.getCustomRoots();
    const pinned = this.configStore.getPinnedIds();
    const combined = [
      ...defaults.map((d) => ({ ...d, pinned: pinned.has(d.id) })),
      ...custom.map((c) => ({ ...c, pinned: c.pinned ?? true })),
    ];

    const summaries: RootFolder[] = [];
    for (const root of combined) {
      const stats = await this.quickFolderStats(root.path);
      summaries.push({
        id: root.id,
        label: root.label,
        path: root.path,
        kind: 'local',
        itemCount: stats.count,
        totalSize: stats.totalSize,
        pinned: root.pinned,
        lastSyncedAt: this.configStore.getLastSyncedAt(),
        syncStatus: this.configStore.getMappedDriveFolder(root.path) ? 'synced' : 'local_only',
      });
    }
    return summaries;
  }

  private async quickFolderStats(dirPath: string): Promise<{ count: number; totalSize: number }> {
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      let count = 0;
      const subDirs: string[] = [];
      let totalSize = 0;
      for (let i = 0; i < entries.length; i += 32) {
        const batch = entries.slice(i, i + 32);
        const stats = await Promise.all(batch.map(async (entry) => {
          try { return await fs.stat(path.join(dirPath, entry.name)); }
          catch { return null; }
        }));
        batch.forEach((entry, index) => {
          const st = stats[index];
          if (!st) return;
          count += 1;
          if (st.isDirectory()) {
            if (entry.name !== 'node_modules' && !entry.name.startsWith('.git')) {
              subDirs.push(path.join(dirPath, entry.name));
            }
          } else totalSize += st.size;
        });
      }
      if (subDirs.length > 0) {
        const nested = await this.scanFolderCategoryStats(subDirs, 3, 3000);
        totalSize += nested.totalBytes;
      }
      return { count, totalSize };
    } catch {
      return { count: 0, totalSize: 0 };
    }
  }

  private async scanFolderCategoryStats(
    startDirs: string[],
    maxDepth = 4,
    maxEntries = 4000,
  ): Promise<{ totals: Map<FileCategory, number>; totalBytes: number }> {
    const totals = new Map<FileCategory, number>([
      ['documents', 0],
      ['media', 0],
      ['archives', 0],
      ['installers', 0],
      ['code', 0],
      ['other', 0],
    ]);
    let totalBytes = 0;
    let visited = 0;
    const queue: Array<{ dir: string; depth: number }> = startDirs.map((dir) => ({ dir, depth: 0 }));

    for (let cursor = 0; cursor < queue.length && visited < maxEntries; cursor += 1) {
      const current = queue[cursor];
      let dirents;
      try {
        dirents = await fs.readdir(current.dir, { withFileTypes: true });
      } catch {
        continue;
      }
      const candidates = dirents.filter((entry) => entry.name !== 'node_modules' && !entry.name.startsWith('.git'))
        .slice(0, maxEntries - visited);
      visited += candidates.length;
      for (let i = 0; i < candidates.length; i += 32) {
        const batch = candidates.slice(i, i + 32);
        const stats = await Promise.all(batch.map(async (entry) => {
          try { return await fs.stat(path.join(current.dir, entry.name)); }
          catch { return null; }
        }));
        batch.forEach((dirent, index) => {
          const st = stats[index];
          if (!st) return;
          const fullPath = path.join(current.dir, dirent.name);
          if (st.isDirectory()) {
            if (current.depth < maxDepth) {
              queue.push({ dir: fullPath, depth: current.depth + 1 });
            }
          } else {
            const cat = categorizeExtension(extractExtension(dirent.name), false);
            totals.set(cat, (totals.get(cat) ?? 0) + st.size);
            totalBytes += st.size;
          }
        });
      }
    }

    return { totals, totalBytes };
  }

  async listDirectory(dirPath: string): Promise<FileEntry[]> {
    const safeDir = this.assertSafePath(dirPath);
    const dirents = await fs.readdir(safeDir, { withFileTypes: true });
    const items: FileEntry[] = [];

    for (let i = 0; i < dirents.length; i += 16) {
      const batch = dirents.slice(i, i + 16);
      const entries = await Promise.all(batch.map(async (dirent): Promise<FileEntry | null> => {
        const fullPath = path.join(safeDir, dirent.name);
        try {
          const st = await fs.stat(fullPath);
          const isDir = dirent.isDirectory();
          const ext = isDir ? '' : extractExtension(dirent.name);
          let childCount: number | undefined;
          if (isDir) {
            try {
              const children = await fs.readdir(fullPath);
              childCount = children.length;
            } catch {
              childCount = undefined;
            }
          }
          return {
            id: `local:${fullPath}`,
            name: dirent.name,
            path: fullPath,
            parentId: safeDir,
            isDirectory: isDir,
            size: isDir ? 0 : st.size,
            modifiedAt: st.mtime.toISOString(),
            extension: ext,
            category: categorizeExtension(ext, isDir),
            source: 'local',
            syncStatus: 'local_only',
            childCount,
          };
        } catch {
          // Ignore locked system files.
          return null;
        }
      }));
      for (const entry of entries) if (entry) items.push(entry);
    }

    items.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, 'id');
    });

    return items;
  }

  async getFolderStats(dirPath: string): Promise<FolderStats> {
    const root = this.assertSafePath(dirPath);
    return this.folderStatsCache.get(root);
  }

  async searchFiles(query: string, rootPath?: string, maxResults = 120): Promise<FileEntry[]> {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return [];

    const startDirs = rootPath ? [this.assertSafePath(rootPath)] : this.getAllowedRootPaths();
    const queue: Array<{ dir: string; depth: number }> = startDirs.map((dir) => ({ dir, depth: 0 }));
    const results: FileEntry[] = [];
    const maxDepth = 4;

    while (queue.length > 0 && results.length < maxResults) {
      const current = queue.shift()!;
      let dirents;
      try {
        dirents = await fs.readdir(current.dir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const dirent of dirents) {
        if (dirent.name === 'node_modules' || dirent.name.startsWith('.git')) continue;
        const fullPath = path.join(current.dir, dirent.name);
        const isDir = dirent.isDirectory();

        if (dirent.name.toLowerCase().includes(cleanQuery)) {
          try {
            const st = await fs.stat(fullPath);
            const ext = isDir ? '' : extractExtension(dirent.name);
            results.push({
              id: `local:${fullPath}`,
              name: dirent.name,
              path: fullPath,
              parentId: current.dir,
              isDirectory: isDir,
              size: isDir ? 0 : st.size,
              modifiedAt: st.mtime.toISOString(),
              extension: ext,
              category: categorizeExtension(ext, isDir),
              source: 'local',
              syncStatus: 'local_only',
            });
            if (results.length >= maxResults) break;
          } catch {
            // Skip
          }
        }

        if (isDir && current.depth < maxDepth) {
          queue.push({ dir: fullPath, depth: current.depth + 1 });
        }
      }
    }

    return results;
  }

  async createFolder(parentPath: string, name: string): Promise<OperationResult> {
    const safeParent = this.assertSafePath(parentPath);
    const trimmed = name.trim();
    if (!trimmed || /[<>:"/\\|?*]/.test(trimmed)) {
      return { ok: false, message: t("Nama folder tidak valid.") };
    }
    const target = path.join(safeParent, trimmed);
    return this.history.record('create', async (record) => {
      await fs.mkdir(target, { recursive: false });
      await record.createdDirectory(target);
      return { ok: true, message: t`Folder "${trimmed}" dibuat.` };
    });
  }

  async renameItem(targetPath: string, newName: string): Promise<OperationResult> {
    const safeTarget = this.assertSafePath(targetPath);
    const trimmed = newName.trim();
    if (!trimmed || /[<>:"/\\|?*]/.test(trimmed)) {
      return { ok: false, message: t("Nama file/folder tidak valid.") };
    }
    const destination = path.join(path.dirname(safeTarget), trimmed);
    this.assertSafePath(destination);
    if (path.resolve(safeTarget) === path.resolve(destination)) return { ok: true };
    try {
      const existing = await fs.lstat(destination);
      const source = await fs.lstat(safeTarget);
      const sameItem = path.resolve(safeTarget).toLowerCase() === path.resolve(destination).toLowerCase() &&
        existing.dev === source.dev && existing.ino === source.ino && existing.birthtimeMs === source.birthtimeMs;
      if (!sameItem) return { ok: false, message: t('Lokasi tujuan sudah terisi.') };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    return this.history.record('rename', async (record) => {
      await fs.rename(safeTarget, destination);
      await record.moved(safeTarget, destination);
      return { ok: true, message: t`Diganti menjadi "${trimmed}".` };
    });
  }

  private resolveUniqueDestPath(desiredPath: string): string {
    if (!fsSync.existsSync(desiredPath)) return desiredPath;
    const ext = path.extname(desiredPath);
    const stem = path.basename(desiredPath, ext);
    const dir = path.dirname(desiredPath);
    let counter = 1;
    let candidate = path.join(dir, `${stem} (${counter})${ext}`);
    while (fsSync.existsSync(candidate)) {
      counter += 1;
      candidate = path.join(dir, `${stem} (${counter})${ext}`);
    }
    return candidate;
  }

  private async moveWithCrossDeviceFallback(src: string, dest: string): Promise<void> {
    try {
      await fs.rename(src, dest);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EXDEV') throw error;
      const st = await fs.lstat(src);
      if (st.isDirectory()) {
        await fs.cp(src, dest, { recursive: true, preserveTimestamps: true });
        await fs.rm(src, { recursive: true, force: true });
      } else {
        await fs.copyFile(src, dest);
        await fs.unlink(src);
      }
    }
  }

  async moveItems(sourcePaths: string[], destinationDir: string): Promise<OperationResult> {
    const resolvedDest = this.assertSafeDestination(destinationDir);
    return this.history.record('move', async (record) => {
      let moved = 0;
      for (const src of sourcePaths) {
        const safeSrc = this.assertSafePath(src);
        const desiredTarget = path.join(resolvedDest, path.basename(safeSrc));
        if (path.resolve(safeSrc).toLowerCase() === path.resolve(desiredTarget).toLowerCase()) continue;
        const finalTarget = this.resolveUniqueDestPath(desiredTarget);
        await this.moveWithCrossDeviceFallback(safeSrc, finalTarget);
        await record.moved(safeSrc, finalTarget);
        moved += 1;
      }
      return { ok: true, count: moved, message: t`${moved} item dipindahkan.` };
    });
  }

  async trashItems(targetPaths: string[]): Promise<OperationResult> {
    let trashed = 0;
    for (const target of targetPaths) {
      const safeTarget = this.assertSafePath(target);
      await shell.trashItem(safeTarget);
      // Windows Recycle Bin does not expose a reliable restore identifier to FileDeck.
      this.history.clear();
      trashed += 1;
    }
    return { ok: true, count: trashed, message: t`${trashed} item dipindahkan ke Recycle Bin.` };
  }

  async openItem(targetPath: string): Promise<OperationResult> {
    const safeTarget = this.assertSafePath(targetPath);
    const err = await shell.openPath(safeTarget);
    if (err) return { ok: false, message: err };
    return { ok: true };
  }

  revealItem(targetPath: string): OperationResult {
    const safeTarget = this.assertSafePath(targetPath);
    shell.showItemInFolder(safeTarget);
    return { ok: true };
  }

  async previewOrganize(dirPath: string): Promise<OrganizeSuggestion[]> {
    const safeDir = this.assertSafePath(dirPath);
    const entries = await this.listDirectory(safeDir);
    const suggestions: OrganizeSuggestion[] = [];

    for (const entry of entries) {
      if (entry.isDirectory || entry.name.startsWith('.')) continue;
      const targetFolderName = ORGANIZE_FOLDER_NAMES[entry.category];
      const targetPath = path.join(safeDir, targetFolderName, entry.name);
      suggestions.push({
        sourcePath: entry.path,
        fileName: entry.name,
        category: entry.category,
        targetFolderName,
        targetPath,
        size: entry.size,
      });
    }
    return suggestions;
  }

  async applyOrganize(suggestions: OrganizeSuggestion[]): Promise<OperationResult> {
    return this.history.record('organize', async (record) => {
      let moved = 0;
      for (const item of suggestions) {
        const safeSrc = this.assertSafePath(item.sourcePath);
        const safeDest = this.assertSafePath(item.targetPath);
        const directory = path.dirname(safeDest);
        try {
          await fs.mkdir(directory);
          await record.createdDirectory(directory);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !(await fs.stat(directory)).isDirectory()) throw error;
        }
        const finalDest = this.resolveUniqueDestPath(safeDest);
        await fs.rename(safeSrc, finalDest);
        await record.moved(safeSrc, finalDest);
        moved += 1;
      }
      return { ok: true, count: moved, message: t`${moved} file berhasil dirapikan.` };
    });
  }

  async getDiskAndCategoryUsage(activeLocalPath?: string): Promise<LocalStorageUsage> {
    const key = activeLocalPath ? path.resolve(activeLocalPath) : 'all-roots';
    return this.usageCache.get(key, () => this.buildDiskAndCategoryUsage(activeLocalPath));
  }

  private async buildDiskAndCategoryUsage(activeLocalPath?: string): Promise<LocalStorageUsage> {
    const roots = this.getAllowedRootPaths();
    const probePath = activeLocalPath && isPathWithinRoots(activeLocalPath, roots)
      ? activeLocalPath
      : roots[0] || app.getPath('home');

    let localUsedBytes = 0;
    let localTotalBytes = 0;
    try {
      const stat = await fs.statfs(probePath);
      localTotalBytes = stat.blocks * stat.bsize;
      const freeBytes = stat.bfree * stat.bsize;
      localUsedBytes = Math.max(0, localTotalBytes - freeBytes);
    } catch {
      localTotalBytes = 0;
      localUsedBytes = 0;
    }

    const scanTargets = activeLocalPath && isPathWithinRoots(activeLocalPath, roots)
      ? [activeLocalPath]
      : roots;

    const { totals } = await this.scanFolderCategoryStats(scanTargets, 4, 4000);

    const orderedCategories: FileCategory[] = [
      'documents',
      'media',
      'archives',
      'installers',
      'code',
      'other',
    ];

    const categories: CategoryUsage[] = orderedCategories.map((category) => ({
      category,
      label: CATEGORY_LABELS[category],
      localBytes: totals.get(category) ?? 0,
      driveBytes: 0,
    }));

    return { localUsedBytes, localTotalBytes, categories };
  }
}
