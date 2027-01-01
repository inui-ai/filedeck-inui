import { t } from '../../shared/i18n';
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { SyncTask } from '../../shared/types';

const MAX_TASKS = 500;

function isSyncTask(value: unknown): value is SyncTask {
  if (!value || typeof value !== 'object') return false;
  const task = value as Record<string, unknown>;
  return (
    typeof task.id === 'string' &&
    typeof task.fileName === 'string' &&
    (task.direction === 'upload' || task.direction === 'download') &&
    typeof task.localPath === 'string' &&
    typeof task.driveFolderId === 'string' &&
    typeof task.progress === 'number' &&
    (task.status === 'queued' ||
      task.status === 'running' ||
      task.status === 'completed' ||
      task.status === 'failed' ||
      task.status === 'cancelled') &&
    typeof task.createdAt === 'string'
  );
}

/**
 * Persists sync task history to the user data directory so the queue survives
 * app restarts. Tasks that were still queued/running at shutdown are marked
 * failed (interrupted) and can be retried by the user.
 */
export class SyncQueueStore {
  private filePath: string;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'filedeck-sync-queue.json');
  }

  load(): SyncTask[] {
    try {
      if (!fs.existsSync(this.filePath)) return [];
      const parsed: unknown = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(isSyncTask)
        .slice(0, MAX_TASKS)
        .map((task) => {
          const progress = Math.max(0, Math.min(100, task.progress));
          if (task.status === 'running' || task.status === 'queued') {
            return {
              ...task,
              progress,
              status: 'failed',
              error: t("Terhenti saat aplikasi ditutup. Jalankan ulang tugas ini."),
            };
          }
          return { ...task, progress };
        });
    } catch {
      return [];
    }
  }

  save(tasks: SyncTask[]): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(
        tmpPath,
        JSON.stringify(tasks.slice(0, MAX_TASKS), null, 2),
        { encoding: 'utf8', mode: 0o600 },
      );
      fs.renameSync(tmpPath, this.filePath);
    } catch (error) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Temp file may not have been created.
      }
      throw error;
    }
  }
}
