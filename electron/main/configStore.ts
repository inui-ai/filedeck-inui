import { t } from '../../shared/i18n';
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface StoredRootConfig {
  id: string;
  label: string;
  path: string;
  pinned?: boolean;
}

export interface StoredDriveSecrets {
  clientId?: string;
  clientSecretEnc?: string;
  tokensEnc?: string;
}

interface PersistedConfig {
  customRoots: StoredRootConfig[];
  removedDefaultIds: string[];
  pinnedRootIds: string[];
  folderSyncMap: Record<string, string>;
  drive: StoredDriveSecrets;
  lastSyncedAt?: string;
}

const DEFAULT_CONFIG: PersistedConfig = {
  customRoots: [],
  removedDefaultIds: [],
  pinnedRootIds: ['default-documents', 'default-downloads', 'default-pictures'],
  folderSyncMap: {},
  drive: {},
};

function requireEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      t("Penyimpanan terenkripsi sistem tidak tersedia. FileDeck tidak menyimpan token atau Client Secret tanpa enkripsi."),
    );
  }
}

function encryptText(plain: string): string {
  requireEncryption();
  return `enc:${safeStorage.encryptString(plain).toString('base64')}`;
}

function decryptText(payload?: string): string | undefined {
  // Only OS-encrypted payloads are accepted. Plain text and legacy "b64:"
  // values are deliberately rejected and removed on the next save.
  if (!payload || !payload.startsWith('enc:')) return undefined;
  if (!safeStorage.isEncryptionAvailable()) return undefined;
  try {
    return safeStorage.decryptString(Buffer.from(payload.slice(4), 'base64'));
  } catch {
    return undefined;
  }
}

export class ConfigStore {
  private configPath: string;
  private data: PersistedConfig;

  constructor() {
    this.configPath = path.join(app.getPath('userData'), 'filedeck-config.json');
    const loaded = this.load();
    this.data = loaded.data;
    if (loaded.droppedLegacySecrets) {
      try {
        this.save();
      } catch {
        // Keep running; the legacy fields are still ignored in memory.
      }
    }
  }

  private load(): { data: PersistedConfig; droppedLegacySecrets: boolean } {
    try {
      if (!fs.existsSync(this.configPath)) {
        return { data: structuredClone(DEFAULT_CONFIG), droppedLegacySecrets: false };
      }
      const raw = fs.readFileSync(this.configPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedConfig>;
      const rawDrive = parsed.drive as Record<string, unknown> | undefined;
      const drive: StoredDriveSecrets = {};
      let droppedLegacySecrets = false;
      if (rawDrive && typeof rawDrive === 'object') {
        if (typeof rawDrive.clientId === 'string') {
          drive.clientId = rawDrive.clientId;
        }
        for (const key of ['clientSecretEnc', 'tokensEnc'] as const) {
          const value = rawDrive[key];
          if (typeof value === 'string' && value.startsWith('enc:')) {
            drive[key] = value;
          } else if (value !== undefined && value !== '') {
            droppedLegacySecrets = true;
          }
        }
      }
      return {
        data: {
          customRoots: Array.isArray(parsed.customRoots) ? parsed.customRoots : [],
          removedDefaultIds: Array.isArray(parsed.removedDefaultIds) ? parsed.removedDefaultIds : [],
          pinnedRootIds: Array.isArray(parsed.pinnedRootIds)
            ? parsed.pinnedRootIds
            : [...DEFAULT_CONFIG.pinnedRootIds],
          folderSyncMap: parsed.folderSyncMap ?? {},
          drive,
          lastSyncedAt: parsed.lastSyncedAt,
        },
        droppedLegacySecrets,
      };
    } catch {
      return { data: structuredClone(DEFAULT_CONFIG), droppedLegacySecrets: false };
    }
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
    const tmpPath = `${this.configPath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, this.configPath);
    } catch (error) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Temp file may not have been created.
      }
      throw error;
    }
  }

  getCustomRoots(): StoredRootConfig[] {
    return this.data.customRoots;
  }

  getRemovedDefaultIds(): Set<string> {
    return new Set(this.data.removedDefaultIds);
  }

  getPinnedIds(): Set<string> {
    return new Set(this.data.pinnedRootIds);
  }

  addCustomRoot(root: StoredRootConfig): void {
    if (this.data.customRoots.some((r) => r.path.toLowerCase() === root.path.toLowerCase())) {
      return;
    }
    this.data.customRoots.push(root);
    this.save();
  }

  removeRoot(rootId: string): void {
    const before = this.data.customRoots.length;
    this.data.customRoots = this.data.customRoots.filter((r) => r.id !== rootId);
    if (before === this.data.customRoots.length && rootId.startsWith('default-')) {
      if (!this.data.removedDefaultIds.includes(rootId)) {
        this.data.removedDefaultIds.push(rootId);
      }
    }
    this.save();
  }

  getDriveCredentials(): { clientId?: string; clientSecret?: string } {
    const clientId = this.data.drive.clientId || process.env.GOOGLE_CLIENT_ID;
    const clientSecret =
      decryptText(this.data.drive.clientSecretEnc) || process.env.GOOGLE_CLIENT_SECRET;
    return { clientId, clientSecret };
  }

  setDriveCredentials(clientId: string, clientSecret: string): void {
    const encryptedSecret = encryptText(clientSecret.trim());
    this.data.drive.clientId = clientId.trim();
    this.data.drive.clientSecretEnc = encryptedSecret;
    this.save();
  }

  getDriveTokens(): Record<string, unknown> | undefined {
    const raw = decryptText(this.data.drive.tokensEnc);
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }

  setDriveTokens(tokens: Record<string, unknown> | undefined): void {
    if (!tokens) {
      delete this.data.drive.tokensEnc;
      this.save();
      return;
    }
    const encrypted = encryptText(JSON.stringify(tokens));
    this.data.drive.tokensEnc = encrypted;
    this.save();
  }

  getLastSyncedAt(): string | undefined {
    return this.data.lastSyncedAt;
  }

  setLastSyncedAt(iso: string): void {
    this.data.lastSyncedAt = iso;
    this.save();
  }

  getMappedDriveFolder(localDir: string): string | undefined {
    const mapped = this.data.folderSyncMap[path.resolve(localDir).toLowerCase()];
    // Older builds mapped folders directly to "root"; treat that as unmapped
    // so each local folder gets its own dedicated Drive folder.
    return mapped && mapped !== 'root' ? mapped : undefined;
  }

  setMappedDriveFolder(localDir: string, driveFolderId: string): void {
    const key = path.resolve(localDir).toLowerCase();
    if (!driveFolderId || driveFolderId === 'root') {
      delete this.data.folderSyncMap[key];
    } else {
      this.data.folderSyncMap[key] = driveFolderId;
    }
    this.save();
  }
}
