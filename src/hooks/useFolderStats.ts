import { useEffect, useRef, useState } from 'react';
import type { FileEntry, FolderStats, FolderStatsTarget } from '../../shared/types';

export function folderStatsKey(target: FolderStatsTarget): string {
  return target.source === 'local' ? `local:${target.path}` : `gdrive:${target.folderId}`;
}

export function entryStatsTarget(entry: FileEntry): FolderStatsTarget | null {
  if (!entry.isDirectory) return null;
  if (entry.source !== 'gdrive') return { source: 'local', path: entry.path };
  return entry.driveFileId ? { source: 'gdrive', folderId: entry.driveFileId } : null;
}

export type FolderStatsResults = Map<string, FolderStats | null>;

export function useFolderStats(targets: FolderStatsTarget[], revision: object): FolderStatsResults {
  const cache = useRef<{ revision: object; values: FolderStatsResults }>({
    revision, values: new Map(),
  });
  const [results, setResults] = useState<FolderStatsResults>(new Map());

  useEffect(() => {
    if (cache.current.revision !== revision) cache.current = { revision, values: new Map() };
    const currentCache = cache.current;
    setResults(new Map(currentCache.values));
    const unique = new Map(targets.map((target) => [folderStatsKey(target), target]));
    const pending = [...unique.entries()].filter(([key]) => !currentCache.values.has(key));
    let cancelled = false;
    let next = 0;
    let frame: number | null = null;

    const publish = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (!cancelled) setResults(new Map(currentCache.values));
      });
    };

    const worker = async () => {
      while (!cancelled && next < pending.length) {
        const [key, target] = pending[next++];
        let value: FolderStats | null = null;
        try {
          value = await window.filedeck?.getFolderStats(target) ?? null;
        } catch {
          // The folder may have moved or Drive may be offline.
        }
        if (cancelled) return;
        currentCache.values.set(key, value);
        publish();
      }
    };
    void worker();
    void worker();
    return () => {
      cancelled = true;
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [targets, revision]);

  return results;
}
