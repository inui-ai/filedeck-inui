const { contextBridge } = require('electron');
const { roots, entries, folderStats } = require('./preview-data.cjs');
const noop = async () => ({ ok: true });
const unsubscribe = () => () => {};

// Hidden preview windows do not reliably receive animation frames on Windows.
contextBridge.executeInMainWorld({ func: () => {
  window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 16);
  window.cancelAnimationFrame = (id) => window.clearTimeout(id);
} });

contextBridge.exposeInMainWorld('filedeck', {
  setLanguage: noop,
  getRoots: async () => roots,
  getDriveAuthStatus: async () => ({ configured: true, connected: true }),
  getSyncTasks: async () => [],
  onSyncUpdate: unsubscribe,
  getLocalHistory: async () => ({ canUndo: false, canRedo: false }),
  onLocalHistoryChange: unsubscribe,
  listLocalFiles: async (path) => path === roots[0].path ? entries : [],
  getFolderStats: async (target) => folderStats(target),
  getStorageSummary: async () => ({
    localUsedBytes: 186 * 2 ** 30, localTotalBytes: 512 * 2 ** 30,
    driveUsedBytes: 7 * 2 ** 30, driveTotalBytes: 15 * 2 ** 30,
    updatedAt: '2026-12-15T10:30:00Z',
    categories: [
      { category: 'media', label: 'Media', localBytes: 2.5e9, driveBytes: 0 },
      { category: 'documents', label: 'Dokumen', localBytes: 1.3e9, driveBytes: 0 },
      { category: 'archives', label: 'Arsip', localBytes: 8e8, driveBytes: 0 },
      { category: 'code', label: 'Kode & Konfig', localBytes: 2e8, driveBytes: 0 },
    ],
  }),
});
