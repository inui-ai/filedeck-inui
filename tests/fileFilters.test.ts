import { describe, expect, it } from 'vitest';
import { filterFileEntries } from '../shared/fileFilters';
import type { FileEntry } from '../shared/types';

const entry = (name: string, changes: Partial<FileEntry> = {}): FileEntry => ({
  id: name, name, path: name, isDirectory: false, size: 10,
  modifiedAt: '2026-01-01T00:00:00Z', extension: 'pdf', category: 'documents',
  source: 'local', syncStatus: 'local_only', ...changes,
});

const files = [
  entry('Folder', { isDirectory: true, category: 'other' }),
  entry('Report.pdf'),
  entry('Photo.png', { category: 'media' }),
  entry('Synced.pdf', { source: 'both', syncStatus: 'synced' }),
  entry('Changed.pdf', { source: 'both', syncStatus: 'modified' }),
  entry('Cloud.pdf', { source: 'gdrive', syncStatus: 'drive_only' }),
  entry('Failed.pdf', { source: 'both', syncStatus: 'error' }),
  entry('Queued.pdf', { syncStatus: 'queued' }),
];
const names = (source: 'all' | 'local' | 'gdrive' | 'pending') =>
  filterFileEntries(files, { query: '', source, category: 'all' }).map((file) => file.name);

describe('file filters', () => {
  it('includes items present on both sides in either source filter', () => {
    expect(names('local')).toContain('Synced.pdf');
    expect(names('local')).not.toContain('Cloud.pdf');
    expect(names('gdrive')).toEqual(['Synced.pdf', 'Changed.pdf', 'Cloud.pdf', 'Failed.pdf']);
  });

  it('shows every non-synced status, including Drive-only items', () => {
    expect(names('pending')).toEqual(['Folder', 'Report.pdf', 'Photo.png', 'Changed.pdf', 'Cloud.pdf', 'Failed.pdf', 'Queued.pdf']);
  });

  it('combines case-insensitive name, category, and source filters', () => {
    const result = filterFileEntries(files, { query: '  REPORT  ', source: 'local', category: 'documents' });
    expect(result.map((file) => file.name)).toEqual(['Report.pdf']);
  });

  it('keeps folders available when filtering file categories', () => {
    const result = filterFileEntries(files, { query: '', source: 'all', category: 'media' });
    expect(result.map((file) => file.name)).toEqual(['Folder', 'Photo.png']);
  });
});
