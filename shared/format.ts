import type { FileCategory, FileEntry } from './types';
import { getLanguage, t } from './i18n';

const DOCUMENT_EXTS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'rtf', 'odt', 'ods',
]);

const MEDIA_EXTS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'bmp', 'heic', 'mp4', 'mov', 'mkv', 'avi', 'webm', 'mp3', 'wav', 'flac', 'aac', 'm4a',
]);

const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso']);

const INSTALLER_EXTS = new Set(['exe', 'msi', 'msix', 'appx', 'dmg', 'pkg', 'deb']);

const CODE_EXTS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'py', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'cs', 'json', 'yaml', 'yml', 'toml', 'html', 'css', 'sql', 'sh', 'ps1',
]);

export const CATEGORY_LABELS: Record<FileCategory, string> = {
  documents: 'Dokumen',
  media: 'Media',
  archives: 'Arsip',
  installers: 'Installer',
  code: 'Kode & Konfig',
  other: 'Lainnya',
};

export const ORGANIZE_FOLDER_NAMES: Record<FileCategory, string> = {
  documents: 'Dokumen',
  media: 'Media',
  archives: 'Arsip',
  installers: 'Installer',
  code: 'Kode',
  other: 'Lainnya',
};

export function extractExtension(fileName: string): string {
  const base = fileName.trim();
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function categorizeExtension(
  ext: string,
  isDirectory = false,
  mimeType?: string,
): FileCategory {
  if (isDirectory) return 'other';
  const clean = ext.replace(/^\./, '').toLowerCase();

  if (DOCUMENT_EXTS.has(clean)) return 'documents';
  if (MEDIA_EXTS.has(clean)) return 'media';
  if (ARCHIVE_EXTS.has(clean)) return 'archives';
  if (INSTALLER_EXTS.has(clean)) return 'installers';
  if (CODE_EXTS.has(clean)) return 'code';

  if (mimeType) {
    if (mimeType.startsWith('application/vnd.google-apps.document') ||
        mimeType.startsWith('application/vnd.google-apps.spreadsheet') ||
        mimeType.startsWith('application/vnd.google-apps.presentation') ||
        mimeType === 'application/pdf') {
      return 'documents';
    }
    if (mimeType.startsWith('image/') || mimeType.startsWith('video/') || mimeType.startsWith('audio/')) {
      return 'media';
    }
  }

  return 'other';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const formatted = idx === 0
    ? `${Math.round(val)}`
    : val.toFixed(val >= 100 ? 0 : 1).replace('.', getLanguage() === 'id' ? ',' : '.');
  return `${formatted} ${units[idx]}`;
}

/**
 * Truncates long filenames in the middle while keeping the extension visible,
 * per dashboard-design guidelines (never truncate off `.pdf` or `.xlsx`).
 */
export function middleTruncate(name: string, maxLength = 34): string {
  if (name.length <= maxLength) return name;
  const dot = name.lastIndexOf('.');
  const hasExt = dot > 0 && name.length - dot <= 8;
  const ext = hasExt ? name.slice(dot) : '';
  const stem = hasExt ? name.slice(0, dot) : name;

  const available = maxLength - ext.length - 1;
  if (available <= 4) {
    return `${name.slice(0, Math.max(4, maxLength - 1))}…`;
  }

  const head = Math.ceil(available * 0.62);
  const tail = available - head;
  return `${stem.slice(0, head)}…${tail > 0 ? stem.slice(-tail) : ''}${ext}`;
}

export function formatTimestamp(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString(getLanguage() === 'id' ? 'id-ID' : 'en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return t('Kemarin');
  }

  return date.toLocaleDateString(getLanguage() === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

/**
 * Reconciles a local folder listing with a Drive folder listing by filename
 * to show whether each item exists locally only, in Drive only, synced, or modified.
 */
export function reconcileEntries(localItems: FileEntry[], driveItems: FileEntry[]): FileEntry[] {
  const driveByKey = new Map<string, FileEntry[]>();
  for (const item of driveItems) {
    const key = `${item.isDirectory ? 'd' : 'f'}:${item.name.toLowerCase()}`;
    const list = driveByKey.get(key) ?? [];
    list.push(item);
    driveByKey.set(key, list);
  }

  const seenDrive = new Set<string>();
  const merged: FileEntry[] = [];

  for (const local of localItems) {
    const key = `${local.isDirectory ? 'd' : 'f'}:${local.name.toLowerCase()}`;
    const candidates = driveByKey.get(key);
    const match = candidates?.find((c) => !seenDrive.has(c.id)) ?? candidates?.[0];
    if (!match) {
      merged.push({ ...local, source: 'local', syncStatus: 'local_only' });
      continue;
    }

    seenDrive.add(match.id);
    const isGoogleDoc = (match.mimeType ?? '').startsWith('application/vnd.google-apps.');
    const localTime = new Date(local.modifiedAt).getTime();
    const driveTime = new Date(match.modifiedAt).getTime();
    const timeDiffMs =
      Number.isFinite(localTime) && Number.isFinite(driveTime)
        ? Math.abs(localTime - driveTime)
        : 0;
    const sizeChanged = !local.isDirectory && !isGoogleDoc && local.size !== match.size;
    // Folder mtimes on Drive do not track local folder mtimes, so matching folders
    // are considered synced once present on both sides.
    const isModified = !local.isDirectory && (sizeChanged || timeDiffMs > 120_000);

    merged.push({
      ...local,
      source: 'both',
      syncStatus: isModified ? 'modified' : 'synced',
      driveFileId: match.driveFileId ?? match.id,
      webViewLink: match.webViewLink,
    });
  }

  for (const drive of driveItems) {
    if (!seenDrive.has(drive.id)) {
      merged.push({
        ...drive,
        source: 'gdrive',
        syncStatus: 'drive_only',
      });
    }
  }

  return merged;
}

export type PaginationToken = number | 'ellipsis-left' | 'ellipsis-right';

/**
 * Generates compact page number buttons with ellipses for large folders.
 */
export function getPaginationTokens(currentPage: number, totalPages: number): PaginationToken[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const tokens: PaginationToken[] = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) tokens.push('ellipsis-left');
  for (let p = start; p <= end; p += 1) {
    tokens.push(p);
  }
  if (end < totalPages - 1) tokens.push('ellipsis-right');
  tokens.push(totalPages);

  return tokens;
}

const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  ...Array.from({ length: 9 }, (_, i) => `COM${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `LPT${i + 1}`),
]);

/**
 * Converts an arbitrary file name (e.g. from Google Drive) into a safe Windows
 * file name: strips reserved characters, trailing dots/spaces, and prefixes
 * reserved device names (CON, NUL, COM1, ...).
 */
export function sanitizeFileName(name: string, fallback = 'file'): string {
  let clean = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim()
    .replace(/[. ]+$/g, '');
  if (!clean) clean = fallback;
  const stem = clean.split('.')[0].toUpperCase();
  if (WINDOWS_RESERVED_NAMES.has(stem)) {
    clean = `_${clean}`;
  }
  return clean;
}
