# FileDeck — Desktop File Organizer & Google Drive Dashboard

Date: 2027-01-01
Status: Approved for implementation

## 1. Purpose & Viewer

- **Subject**: Personal Windows desktop file management and Google Drive synchronization (`FileDeck`).
- **Viewer**: Computer owner managing daily documents, downloads, media, and project backups on a desktop/laptop display.
- **Primary 5-second question**: Where do my files live (Local, Google Drive, or synced), how much storage is used across both, and what needs organizing or syncing?
- **Primary actions**: Browse local folders & Google Drive, search (`Ctrl+K`), filter by source/sync state, bulk move/rename/trash (`shell.trashItem`), auto-organize by category, upload to Drive, download to Local, and inspect sync queue.
- **Type**: Reference + Operational hybrid.

## 2. Visual Direction (`dashboard-design`)

- **Character**: Calm, exact, tactile.
- **World**: Studio archive desk & precision desktop instrument — dark graphite surfaces (`#0f0f10` sidebar, `#141415` page, `#19191b` card, `#232325` raised), hairline 8% borders, and a restrained cobalt-blue accent (`#4c8bf5`) reserved strictly for selection, primary action, and active sync progress. Optional light theme supported via `data-theme="light"`.
- **Typography**: `Geist` (`400` and `500`) for UI & tables with `tabular-nums`, `Geist Mono` exclusively for file paths, timestamps, and sync IDs.
- **Moments (2 max)**:
  1. **Pinned Folder Cards**: Layered SVG/CSS folder objects with paper previews and real inline metadata (item count, size, sync freshness).
  2. **Storage Composition Strip**: Horizontal stacked bar comparing Local vs. Google Drive capacity by category (Documents, Media, Archives, Other).
- **Signature**: Live connection & freshness badge (`Terhubung · Sync HH:MM`) and consistent keycap hints (`Ctrl+K`, `F2`, `Del`).

## 3. Architecture

### 3.1 Process Isolation (Electron Security)
- `electron/main/`: Node.js main process owning filesystem access, OS Recycle Bin operations, loopback OAuth server, encrypted token persistence (`safeStorage`), and Google Drive API v3 calls.
- `electron/preload/index.ts`: Strict `contextBridge.exposeInMainWorld('filedeck', ...)` API with `contextIsolation: true` and `nodeIntegration: false`.
- `shared/`: Pure TypeScript types and shared utilities (`formatBytes`, `middleTruncate`, `categorizeExtension`, `reconcileEntries`) tested with Vitest.
- `src/`: React + TypeScript UI consuming `window.filedeck`.

### 3.2 Local File Operations
- Configured root folders default to Windows user directories (`Desktop`, `Documents`, `Downloads`, `Pictures`) plus any user-added custom folders via native `dialog.showOpenDialog`.
- Safe path resolution validates every requested path stays within allowed roots or explicitly picked target paths.
- Destructive deletion always routes through `shell.trashItem` (Recycle Bin) with explicit confirmation naming item count.
- **Auto-Organize Preview**: Scans a selected local folder, groups files by category (`Dokumen`, `Gambar`, `Video`, `Audio`, `Arsip`, `Installer`, `Kode`), presents a dry-run preview table before moving files into subfolders.

### 3.3 Google Drive OAuth 2.0 & Sync
- User provides Google Cloud OAuth Desktop `Client ID` & `Client Secret` in Settings (or `.env`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`).
- Loopback HTTP server binds `127.0.0.1` on an ephemeral port (`0`), launches system browser via `shell.openExternal`, exchanges authorization code for tokens, and stores `refresh_token` encrypted via Electron `safeStorage` in `app.getPath('userData')`.
- Supports: listing Drive files/folders (`My Drive`, `Shared with me`, `Trash`), storage quota (`about.get`), uploading local files to a selected Drive folder with progress events, downloading Drive files to a chosen local directory, creating Drive folders, and reconciling local folder entries against a target Drive folder to surface `Synced`, `Local Only`, `Drive Only`, and `Modified` states.

## 4. Verification Plan
- Unit tests via `vitest` covering `middleTruncate`, `categorizeExtension`, `formatBytes`, path validation, and local/Drive reconciliation.
- Full TypeScript check (`npm run typecheck`) and production bundle (`npm run build`).
- Electron smoke launch + visual verification of rendered UI states.
