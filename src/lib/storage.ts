import type {
  EncryptedBlob,
  PersistedStore,
  StoredWorkspaceRecord,
  WorkspaceSecrets,
} from '../types/workspace';
import {
  createVaultVerifier,
  decryptJson,
  encryptJson,
  generateId,
  verifyVaultPassphrase,
} from './crypto';

const STORAGE_KEY = 'naikee.store.v1';

export function createEmptyStore(): PersistedStore {
  return {
    version: 1,
    vault: {
      enabled: false,
      updatedAt: Date.now(),
    },
    workspaces: [],
  };
}

export function loadPersistedStore(): PersistedStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyStore();
    const parsed = JSON.parse(raw) as Partial<PersistedStore>;
    if (parsed.version !== 1 || !Array.isArray(parsed.workspaces)) {
      return createEmptyStore();
    }
    return {
      version: 1,
      vault: parsed.vault ?? { enabled: false, updatedAt: Date.now() },
      workspaces: parsed.workspaces,
      activeWorkspaceId: parsed.activeWorkspaceId,
    };
  } catch {
    return createEmptyStore();
  }
}

export function savePersistedStore(store: PersistedStore): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

export async function unlockVaultRecords(
  store: PersistedStore,
  passphrase: string,
): Promise<Record<string, WorkspaceSecrets> | null> {
  if (!store.vault.enabled || !store.vault.verifier) return {};
  const ok = await verifyVaultPassphrase(store.vault.verifier, passphrase);
  if (!ok) return null;

  const unlocked: Record<string, WorkspaceSecrets> = {};
  for (const rec of store.workspaces) {
    if (rec.encryptedSecrets) {
      unlocked[rec.config.id] = await decryptJson<WorkspaceSecrets>(
        rec.encryptedSecrets,
        passphrase,
      );
    } else if (rec.plainSecrets) {
      unlocked[rec.config.id] = rec.plainSecrets;
    }
  }
  return unlocked;
}

export async function enableVaultOnStore(
  store: PersistedStore,
  passphrase: string,
  runtimeSecrets: Record<string, WorkspaceSecrets>,
): Promise<PersistedStore> {
  const verifier = await createVaultVerifier(passphrase);
  const nextWorkspaces: StoredWorkspaceRecord[] = [];

  for (const rec of store.workspaces) {
    if (rec.config.sessionOnlySecrets) {
      nextWorkspaces.push({ config: rec.config });
      continue;
    }
    const secrets = rec.plainSecrets ?? runtimeSecrets[rec.config.id];
    if (secrets) {
      const encryptedSecrets = await encryptJson(secrets, passphrase);
      nextWorkspaces.push({ config: rec.config, encryptedSecrets });
    } else {
      nextWorkspaces.push({ config: rec.config, encryptedSecrets: rec.encryptedSecrets });
    }
  }

  return {
    ...store,
    vault: {
      enabled: true,
      verifier,
      updatedAt: Date.now(),
    },
    workspaces: nextWorkspaces,
  };
}

export async function disableVaultOnStore(
  store: PersistedStore,
  passphrase: string,
): Promise<PersistedStore | null> {
  const unlocked = await unlockVaultRecords(store, passphrase);
  if (unlocked === null) return null;

  const nextWorkspaces: StoredWorkspaceRecord[] = store.workspaces.map((rec) => {
    if (rec.config.sessionOnlySecrets) {
      return { config: rec.config };
    }
    const secrets = unlocked[rec.config.id] ?? rec.plainSecrets;
    return {
      config: rec.config,
      plainSecrets: secrets,
    };
  });

  return {
    ...store,
    vault: {
      enabled: false,
      updatedAt: Date.now(),
    },
    workspaces: nextWorkspaces,
  };
}

export interface ExportedWorkspaceBundle {
  app: 'naikee';
  version: 1;
  exportedAt: string;
  includeSecrets: boolean;
  encrypted: boolean;
  payload?: EncryptedBlob;
  workspaces?: StoredWorkspaceRecord[];
}

export async function buildExportBundle(
  records: StoredWorkspaceRecord[],
  runtimeSecrets: Record<string, WorkspaceSecrets>,
  options: {
    includeSecrets: boolean;
    passphrase?: string;
    selectedIds?: string[];
  },
): Promise<ExportedWorkspaceBundle> {
  const filtered = options.selectedIds?.length
    ? records.filter((r) => options.selectedIds!.includes(r.config.id))
    : records;

  const prepared: StoredWorkspaceRecord[] = filtered.map((r) => {
    if (!options.includeSecrets) {
      return { config: r.config };
    }
    const secrets = runtimeSecrets[r.config.id] ?? r.plainSecrets;
    return {
      config: r.config,
      plainSecrets: secrets,
    };
  });

  if (options.includeSecrets && options.passphrase) {
    const encrypted = await encryptJson(prepared, options.passphrase);
    return {
      app: 'naikee',
      version: 1,
      exportedAt: new Date().toISOString(),
      includeSecrets: true,
      encrypted: true,
      payload: encrypted,
    };
  }

  return {
    app: 'naikee',
    version: 1,
    exportedAt: new Date().toISOString(),
    includeSecrets: options.includeSecrets,
    encrypted: false,
    workspaces: prepared,
  };
}

export async function parseImportBundle(
  rawJson: string,
  passphrase?: string,
): Promise<{
  needsPassphrase: boolean;
  records?: { config: StoredWorkspaceRecord['config']; secrets?: WorkspaceSecrets }[];
}> {
  const parsed = JSON.parse(rawJson) as Partial<ExportedWorkspaceBundle>;
  if (parsed.app !== 'naikee' || parsed.version !== 1) {
    throw new Error('Invalid Naikee workspace export file.');
  }

  if (parsed.encrypted) {
    if (!parsed.payload) {
      throw new Error('Encrypted export is missing payload.');
    }
    if (!passphrase) {
      return { needsPassphrase: true };
    }
    const decrypted = await decryptJson<StoredWorkspaceRecord[]>(parsed.payload, passphrase);
    return {
      needsPassphrase: false,
      records: decrypted.map((r) => ({
        config: { ...r.config, id: generateId(), updatedAt: Date.now() },
        secrets: r.plainSecrets,
      })),
    };
  }

  if (!Array.isArray(parsed.workspaces)) {
    throw new Error('Export file contains no workspace array.');
  }

  return {
    needsPassphrase: false,
    records: parsed.workspaces.map((r) => ({
      config: { ...r.config, id: generateId(), updatedAt: Date.now() },
      secrets: r.plainSecrets,
    })),
  };
}

export const WORKSPACE_COLORS = [
  '#38bdf8', // sky
  '#818cf8', // indigo
  '#34d399', // emerald
  '#fbbf24', // amber
  '#f472b6', // pink
  '#a78bfa', // violet
  '#fb7185', // rose
  '#2dd4bf', // teal
];
