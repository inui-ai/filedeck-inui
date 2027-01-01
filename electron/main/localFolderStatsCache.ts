import { t } from '../../shared/i18n';
import fs from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import type { FolderStats } from '../../shared/types';

const CACHE_TTL_MS = 30_000;
const MAX_CACHED_FOLDERS = 50_000;

function pathKey(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function containsPath(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function emptyStats(): FolderStats {
  return { fileCount: 0, folderCount: 0, sizeBytes: 0, complete: true, sizeComplete: true };
}

type Frame = { dir: string; stats: FolderStats; parent?: Frame; finish?: boolean };

/** Reuses the statistics of every subtree found during a local scan. */
export class LocalFolderStatsCache {
  private values = new Map<string, { stats: FolderStats; expires: number }>();
  private running = new Map<string, Promise<FolderStats>>();
  private generation = 0;
  private active = 0;
  private waiting: Array<() => void> = [];

  invalidate(): void {
    this.generation += 1;
    this.values.clear();
    this.running.clear();
  }

  private async withScanSlot<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= 2) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.active += 1;
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    }
  }

  async get(dirPath: string): Promise<FolderStats> {
    const key = pathKey(dirPath);
    const cached = this.values.get(key);
    if (cached && cached.expires > Date.now()) return { ...cached.stats };
    if (cached) this.values.delete(key);

    for (const [ancestor, promise] of this.running) {
      if (containsPath(ancestor, key)) {
        const result = await promise;
        if (ancestor === key) return { ...result };
        const child = this.values.get(key);
        if (child && child.expires > Date.now()) return { ...child.stats };
        break;
      }
    }

    const generation = this.generation;
    const promise = this.withScanSlot(() => this.scan(key, generation));
    this.running.set(key, promise);
    try {
      return { ...await promise };
    } finally {
      if (this.running.get(key) === promise) this.running.delete(key);
    }
  }

  private async scan(root: string, generation: number): Promise<FolderStats> {
    const rootFrame: Frame = { dir: root, stats: emptyStats() };
    const stack: Frame[] = [rootFrame];
    while (stack.length) {
      if (generation !== this.generation) throw new Error(t("Pemindaian diperbarui."));
      const frame = stack.pop()!;
      if (frame.finish) {
        if (this.values.size >= MAX_CACHED_FOLDERS) {
          this.values.delete(this.values.keys().next().value!);
        }
        this.values.set(pathKey(frame.dir), { stats: { ...frame.stats }, expires: Date.now() + CACHE_TTL_MS });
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
      let entries: Dirent[];
      try {
        entries = await fs.readdir(frame.dir, { withFileTypes: true });
      } catch {
        frame.stats.complete = false;
        frame.stats.sizeComplete = false;
        entries = [];
      }
      const files: string[] = [];
      stack.push({ ...frame, finish: true });
      for (const entry of entries) {
        const fullPath = path.join(frame.dir, entry.name);
        if (entry.isDirectory()) {
          frame.stats.folderCount += 1;
          stack.push({ dir: fullPath, stats: emptyStats(), parent: frame });
        } else if (entry.isFile()) {
          frame.stats.fileCount += 1;
          files.push(fullPath);
        } else {
          frame.stats.complete = false;
          frame.stats.sizeComplete = false;
        }
      }
      for (let i = 0; i < files.length; i += 32) {
        await Promise.all(files.slice(i, i + 32).map(async (file) => {
          try {
            const stat = await fs.stat(file);
            frame.stats.sizeBytes += stat.size;
          }
          catch { frame.stats.sizeComplete = false; }
        }));
      }
    }
    return rootFrame.stats;
  }
}
