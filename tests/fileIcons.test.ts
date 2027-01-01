import { describe, expect, it } from 'vitest';
import { fileIconName, folderIconName } from '../shared/fileIcons';

describe('file icons', () => {
  it('selects icons by extension, filename, and Google Workspace type', () => {
    const entry = { name: 'report.pdf', extension: 'PDF', isDirectory: false };
    expect(fileIconName(entry)).toBe('pdf');
    expect(fileIconName({ ...entry, name: 'Dockerfile', extension: '' })).toBe('docker');
    expect(fileIconName({ ...entry, extension: '', mimeType: 'application/vnd.google-apps.document' })).toBe('word');
    expect(fileIconName({ ...entry, extension: 'unknown' })).toBe('file');
  });

  it('uses named folder icons with a default for other folders', () => {
    expect(folderIconName('Downloads')).toBe('folder-download');
    expect(folderIconName('Dokumen')).toBe('folder-docs');
    expect(folderIconName('Project A')).toBe('folder');
  });
});
