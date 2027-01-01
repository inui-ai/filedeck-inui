// Fictional data for documentation screenshots. No filesystem or Drive access.
const roots = [
  { id: 'documents', label: 'Documents', path: 'C:\\Preview\\Documents', itemCount: 8, totalSize: 4.8e9, pinned: true, syncStatus: 'synced' },
  { id: 'downloads', label: 'Downloads', path: 'C:\\Preview\\Downloads', itemCount: 12, totalSize: 2.1e9, pinned: true, syncStatus: 'local_only' },
  { id: 'pictures', label: 'Pictures', path: 'C:\\Preview\\Pictures', itemCount: 36, totalSize: 8.6e9, pinned: true, syncStatus: 'local_only' },
  { id: 'desktop', label: 'Desktop', path: 'C:\\Preview\\Desktop', itemCount: 4, totalSize: 3e6, pinned: false, syncStatus: 'local_only' },
].map((root) => ({ ...root, kind: 'local' }));

const entries = [
  ['Design Assets', '', 0, 'other', true],
  ['Projects', '', 0, 'other', true],
  ['Reference', '', 0, 'other', true],
  ['Brand Guide.pdf', 'pdf', 2400000, 'documents', false],
  ['Project Brief.docx', 'docx', 850000, 'documents', false],
  ['Roadmap.xlsx', 'xlsx', 1250000, 'documents', false],
  ['Sample Archive.zip', 'zip', 84000000, 'archives', false],
  ['Studio Preview.png', 'png', 4200000, 'media', false],
].map(([name, extension, size, category, isDirectory], index) => ({
  id: `sample-${index}`, name, extension, size, category, isDirectory,
  path: `C:\\Preview\\Documents\\${name}`, source: 'local',
  syncStatus: index === 3 || index === 4 ? 'synced' : 'local_only',
  modifiedAt: '2026-12-15T10:30:00Z',
}));

const stats = {
  documents: [1284, 86, 4.8e9], downloads: [238, 14, 2.1e9],
  pictures: [1640, 32, 8.6e9], desktop: [18, 4, 3e6],
};
function folderStats(target) {
  const key = String(target.path || '').split('\\').pop().toLowerCase();
  const [fileCount, folderCount, sizeBytes] = stats[key] || [42, 3, 1.2e8];
  return { fileCount, folderCount, sizeBytes, complete: true, sizeComplete: true };
}

module.exports = { roots, entries, folderStats };
