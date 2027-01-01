import { spawn } from 'node:child_process';
import path from 'node:path';
import { t } from '../../shared/i18n';
import type { OperationResult } from '../../shared/types';

export async function openWindowsRecycleBin(platform: NodeJS.Platform = process.platform): Promise<OperationResult> {
  if (platform !== 'win32') {
    return { ok: false, message: t('Recycle Bin Windows tidak tersedia di sistem ini.') };
  }
  return new Promise((resolve) => {
    const explorer = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'),
      ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' });
    explorer.once('error', () => resolve({ ok: false, message: t('Gagal membuka Recycle Bin Windows.') }));
    explorer.once('spawn', () => {
      explorer.unref();
      resolve({ ok: true });
    });
  });
}
