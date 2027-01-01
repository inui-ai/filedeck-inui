import { describe, expect, it } from 'vitest';
import {
  categorizeExtension,
  extractExtension,
  formatBytes,
  formatTimestamp,
  getPaginationTokens,
  middleTruncate,
  reconcileEntries,
  sanitizeFileName,
} from '../shared/format';
import type { FileEntry } from '../shared/types';

describe('shared/format utilities', () => {
  it('extracts lowercase extensions cleanly', () => {
    expect(extractExtension('Laporan-Q4.XLSX')).toBe('xlsx');
    expect(extractExtension('README')).toBe('');
    expect(extractExtension('.gitignore')).toBe('');
  });

  it('categorizes extensions and Google Workspace MIME types', () => {
    expect(categorizeExtension('pdf')).toBe('documents');
    expect(categorizeExtension('png')).toBe('media');
    expect(categorizeExtension('zip')).toBe('archives');
    expect(categorizeExtension('msi')).toBe('installers');
    expect(categorizeExtension('tsx')).toBe('code');
    expect(categorizeExtension('', true)).toBe('other');
    expect(categorizeExtension('', false, 'application/vnd.google-apps.spreadsheet')).toBe('documents');
  });

  it('formats bytes in Indonesian decimal notation', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2,5 MB');
  });

  it('truncates long filenames in the middle while preserving the extension', () => {
    const longName = 'Laporan-Keuangan-Kuartal-Empat-2026-Final-Revisi.xlsx';
    const truncated = middleTruncate(longName, 28);
    expect(truncated.length).toBeLessThanOrEqual(28);
    expect(truncated.endsWith('.xlsx')).toBe(true);
    expect(truncated).toContain('…');
    expect(middleTruncate('short.pdf', 28)).toBe('short.pdf');
  });

  it('formats same-day timestamps and yesterday cleanly', () => {
    const now = new Date('2027-01-01T15:30:00+08:00');
    expect(formatTimestamp('2027-01-01T09:05:00+08:00', now)).toMatch(/09[:.]05/);
    expect(formatTimestamp('2026-12-31T12:00:00+08:00', now)).toBe('Kemarin');
  });

  it('reconciles local and Google Drive entries accurately', () => {
    const localItems: FileEntry[] = [
      {
        id: 'local:1',
        name: 'Kontrak.pdf',
        path: 'C:\\Docs\\Kontrak.pdf',
        isDirectory: false,
        size: 1024,
        modifiedAt: '2027-01-01T10:00:00.000Z',
        extension: 'pdf',
        category: 'documents',
        source: 'local',
        syncStatus: 'local_only',
      },
      {
        id: 'local:2',
        name: 'Draft.docx',
        path: 'C:\\Docs\\Draft.docx',
        isDirectory: false,
        size: 2048,
        modifiedAt: '2027-01-01T10:00:00.000Z',
        extension: 'docx',
        category: 'documents',
        source: 'local',
        syncStatus: 'local_only',
      },
    ];

    const driveItems: FileEntry[] = [
      {
        id: 'gdrive:g1',
        name: 'Kontrak.pdf',
        path: 'gdrive://root/Kontrak.pdf',
        isDirectory: false,
        size: 1024,
        modifiedAt: '2027-01-01T10:00:30.000Z',
        extension: 'pdf',
        category: 'documents',
        source: 'gdrive',
        syncStatus: 'drive_only',
        driveFileId: 'g1',
      },
      {
        id: 'gdrive:g2',
        name: 'Draft.docx',
        path: 'gdrive://root/Draft.docx',
        isDirectory: false,
        size: 1500,
        modifiedAt: '2027-01-01T10:00:00.000Z',
        extension: 'docx',
        category: 'documents',
        source: 'gdrive',
        syncStatus: 'drive_only',
        driveFileId: 'g2',
      },
      {
        id: 'gdrive:g3',
        name: 'Catatan-Cloud.txt',
        path: 'gdrive://root/Catatan-Cloud.txt',
        isDirectory: false,
        size: 320,
        modifiedAt: '2027-01-01T08:00:00.000Z',
        extension: 'txt',
        category: 'documents',
        source: 'gdrive',
        syncStatus: 'drive_only',
        driveFileId: 'g3',
      },
    ];

    const merged = reconcileEntries(localItems, driveItems);
    expect(merged).toHaveLength(3);
    expect(merged.find((i) => i.name === 'Kontrak.pdf')?.syncStatus).toBe('synced');
    expect(merged.find((i) => i.name === 'Draft.docx')?.syncStatus).toBe('modified');
    expect(merged.find((i) => i.name === 'Catatan-Cloud.txt')?.syncStatus).toBe('drive_only');
  });

  it('keeps matching directories synced even when folder timestamps differ', () => {
    const localItems: FileEntry[] = [
      {
        id: 'local:dir',
        name: 'Proyek',
        path: 'C:\\Docs\\Proyek',
        isDirectory: true,
        size: 0,
        modifiedAt: '2027-01-01T10:00:00.000Z',
        extension: '',
        category: 'other',
        source: 'local',
        syncStatus: 'local_only',
      },
    ];
    const driveItems: FileEntry[] = [
      {
        id: 'gdrive:dir',
        name: 'Proyek',
        path: 'gdrive://root/Proyek',
        isDirectory: true,
        size: 0,
        modifiedAt: '2026-12-01T10:00:00.000Z',
        extension: '',
        category: 'other',
        source: 'gdrive',
        syncStatus: 'drive_only',
        driveFileId: 'dir',
      },
    ];

    const merged = reconcileEntries(localItems, driveItems);
    expect(merged).toHaveLength(1);
    expect(merged[0].syncStatus).toBe('synced');
  });

  it('builds compact pagination tokens with ellipses', () => {
    expect(getPaginationTokens(1, 4)).toEqual([1, 2, 3, 4]);
    expect(getPaginationTokens(1, 10)).toEqual([1, 2, 'ellipsis-right', 10]);
    expect(getPaginationTokens(5, 10)).toEqual([1, 'ellipsis-left', 4, 5, 6, 'ellipsis-right', 10]);
    expect(getPaginationTokens(10, 10)).toEqual([1, 'ellipsis-left', 9, 10]);
  });

  it('sanitizes Drive file names into safe Windows names', () => {
    expect(sanitizeFileName('laporan: Q4/2026?.pdf')).toBe('laporan_ Q4_2026_.pdf');
    expect(sanitizeFileName('CON.txt')).toBe('_CON.txt');
    expect(sanitizeFileName('trailing...')).toBe('trailing');
    expect(sanitizeFileName('..', 'fallback')).toBe('fallback');
    expect(sanitizeFileName('normal file.docx')).toBe('normal file.docx');
  });
});
