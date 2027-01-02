import type { FileCategory, FileEntry } from './types';

export type SourceFilter = 'all' | 'local' | 'gdrive' | 'pending';

export function filterFileEntries(
  entries: FileEntry[],
  filters: { query: string; source: SourceFilter; category: 'all' | FileCategory },
): FileEntry[] {
  const query = filters.query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (query && !entry.name.toLowerCase().includes(query)) return false;
    if (filters.source === 'local' && entry.source === 'gdrive') return false;
    if (filters.source === 'gdrive' && entry.source === 'local') return false;
    if (filters.source === 'pending' && entry.syncStatus === 'synced') return false;
    // Keep folders visible so users can navigate while filtering file types.
    if (filters.category !== 'all' && !entry.isDirectory && entry.category !== filters.category) return false;
    return true;
  });
}
