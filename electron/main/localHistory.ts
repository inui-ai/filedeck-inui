import fs from 'node:fs/promises';
import path from 'node:path';
import { t } from '../../shared/i18n';
import type { LocalHistoryAction, LocalHistoryState, OperationResult } from '../../shared/types';

type Stamp = { dev: number; ino: number; birth: number; directory: boolean; size: number; modified: number };
type Step =
  | { kind: 'move'; from: string; to: string; stamp: Stamp }
  | { kind: 'directory'; path: string; stamp: Stamp };
type Entry = { action: LocalHistoryAction; steps: Step[]; applied: number };

async function getStamp(target: string): Promise<Stamp> {
  const stat = await fs.lstat(target);
  return {
    dev: stat.dev, ino: stat.ino, birth: stat.birthtimeMs, directory: stat.isDirectory(),
    size: stat.size, modified: stat.mtimeMs,
  };
}

function sameItem(a: Stamp, b: Stamp, directoryOnly: boolean): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.birth === b.birth &&
    a.directory === b.directory &&
    (directoryOnly || (a.size === b.size && a.modified === b.modified));
}

async function exists(target: string): Promise<boolean> {
  try { await fs.lstat(target); return true; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export interface HistoryRecorder {
  moved: (from: string, to: string) => Promise<void>;
  createdDirectory: (directory: string) => Promise<void>;
}

/** Session-only history. Paths and actual destinations are captured after each successful change. */
export class LocalHistory {
  private entries: Entry[] = [];
  private cursor = 0;

  constructor(
    private readonly checkPath: (target: string) => void,
    private readonly moveExact: (from: string, to: string) => Promise<void>,
  ) {}

  state(): LocalHistoryState {
    const current = this.entries[this.cursor];
    const undo = current?.applied ? current : this.entries[this.cursor - 1];
    const redo = current;
    return {
      canUndo: Boolean(undo), canRedo: Boolean(redo),
      undoAction: undo?.action, redoAction: redo?.action,
    };
  }

  clear(): void { this.entries = []; this.cursor = 0; }

  async record<T>(action: LocalHistoryAction, operation: (recorder: HistoryRecorder) => Promise<T>): Promise<T> {
    const steps: Step[] = [];
    const recorder: HistoryRecorder = {
      moved: async (from, to) => { steps.push({ kind: 'move', from, to, stamp: await getStamp(to) }); },
      createdDirectory: async (directory) => {
        steps.push({ kind: 'directory', path: directory, stamp: await getStamp(directory) });
      },
    };
    try { return await operation(recorder); }
    finally {
      if (steps.length) {
        // A new edit discards the redo branch. Preserve any already-applied part of an interrupted undo.
        const partial = this.entries[this.cursor];
        if (partial?.applied) {
          this.entries.splice(this.cursor);
          this.entries.push({ ...partial, steps: partial.steps.slice(0, partial.applied) });
          this.cursor += 1;
        } else {
          this.entries.splice(this.cursor);
        }
        this.entries.push({ action, steps, applied: steps.length });
        this.cursor += 1;
        if (this.entries.length > 30) { this.entries.shift(); this.cursor -= 1; }
      }
    }
  }

  private async applyStep(step: Step, forward: boolean): Promise<void> {
    if (step.kind === 'directory') {
      this.checkPath(step.path);
      if (forward) {
        if (await exists(step.path)) throw new Error(t('Lokasi tujuan sudah terisi.'));
        await fs.mkdir(step.path);
        step.stamp = await getStamp(step.path);
      } else {
        if (!sameItem(step.stamp, await getStamp(step.path), true)) {
          throw new Error(t('Item telah berubah di luar FileDeck.'));
        }
        // rmdir refuses to remove a folder containing anything.
        await fs.rmdir(step.path);
      }
      return;
    }
    const from = forward ? step.from : step.to;
    const to = forward ? step.to : step.from;
    this.checkPath(from);
    this.checkPath(to);
    const actual = await getStamp(from);
    if (!sameItem(step.stamp, actual, false)) throw new Error(t('Item telah berubah di luar FileDeck.'));
    const sameName = path.resolve(from).toLowerCase() === path.resolve(to).toLowerCase();
    if (await exists(to) && (!sameName || !sameItem(actual, await getStamp(to), false))) {
      throw new Error(t('Lokasi tujuan sudah terisi.'));
    }
    await this.moveExact(from, to);
    step.stamp = await getStamp(to);
  }

  async undo(): Promise<OperationResult> {
    if (!this.state().canUndo) return { ok: false, message: t('Tidak ada tindakan untuk diurungkan.') };
    const index = this.entries[this.cursor]?.applied ? this.cursor : this.cursor - 1;
    const entry = this.entries[index];
    this.cursor = index;
    try {
      while (entry.applied > 0) {
        await this.applyStep(entry.steps[entry.applied - 1], false);
        entry.applied -= 1;
      }
      return { ok: true, message: t('Tindakan berhasil diurungkan.') };
    } catch {
      if (entry.applied === entry.steps.length) this.cursor = index + 1;
      return { ok: false, message: t('Undo terhenti karena item berubah, hilang, atau lokasi tujuan tidak tersedia.') };
    }
  }

  async redo(): Promise<OperationResult> {
    if (!this.state().canRedo) return { ok: false, message: t('Tidak ada tindakan untuk diulangi.') };
    const entry = this.entries[this.cursor];
    try {
      while (entry.applied < entry.steps.length) {
        await this.applyStep(entry.steps[entry.applied], true);
        entry.applied += 1;
      }
      this.cursor += 1;
      return { ok: true, message: t('Tindakan berhasil diulangi.') };
    } catch {
      return { ok: false, message: t('Redo terhenti karena item berubah, hilang, atau lokasi tujuan tidak tersedia.') };
    }
  }
}
