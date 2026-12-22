import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { S3Client } from '@aws-sdk/client-s3';
import type {
  OpenTab,
  S3ObjectMeta,
  ToastMessage,
  TransferItem,
  TreeNode,
} from '../types/s3';
import type {
  PersistedStore,
  ResolvedWorkspace,
  SseCKeyConfig,
  StoredWorkspaceRecord,
  WorkspaceConfig,
  WorkspaceSecrets,
} from '../types/workspace';
import { encryptJson, generateId } from '../lib/crypto';
import {
  createS3Client,
  formatS3Error,
  getObjectBytes,
  headObjectMeta,
  putTextObject,
  uploadFileMultipart,
} from '../lib/s3Client';
import {
  disableVaultOnStore,
  enableVaultOnStore,
  loadPersistedStore,
  savePersistedStore,
  unlockVaultRecords,
} from '../lib/storage';
import { isLikelyCorsOrNetworkError } from '../lib/corsSnippets';
import {
  detectLanguage,
  detectPreviewCategory,
  getFileName,
  guessContentType,
  isLikelyBinaryBuffer,
} from '../lib/fileTypes';
import { isLikelyWrongSseCKey, resolveSseC } from '../lib/ssec';
import { parseHashRoute, routeToHash, useAppRoute, type AppRoute } from '../lib/router';

export interface SseCPromptState {
  title: string;
  description?: string;
  bucket: string;
  key: string;
  initialError?: string;
  availableKeys: SseCKeyConfig[];
  allowSkip?: boolean;
  resolve: (result: { key?: SseCKeyConfig; saveToKeyring?: boolean; skip?: boolean } | null) => void;
}

interface AppContextValue {
  // Store & Vault
  store: PersistedStore;
  vaultLocked: boolean;
  masterPassphrase: string | null;
  workspaces: ResolvedWorkspace[];
  activeWorkspaceId: string | null;
  activeWorkspace: ResolvedWorkspace | null;
  s3Client: S3Client | null;

  // Vault Actions
  unlockVault: (passphrase: string) => Promise<boolean>;
  lockVault: () => void;
  enableVault: (passphrase: string) => Promise<void>;
  disableVault: (passphrase: string) => Promise<boolean>;

  // Workspace Actions
  selectWorkspace: (id: string) => void;
  saveWorkspace: (config: WorkspaceConfig, secrets?: WorkspaceSecrets, isNew?: boolean) => Promise<void>;
  deleteWorkspace: (id: string) => void;
  provideSessionSecrets: (workspaceId: string, secrets: WorkspaceSecrets) => void;
  importWorkspaces: (
    records: { config: WorkspaceConfig; secrets?: WorkspaceSecrets }[],
  ) => Promise<void>;
  addKeyToWorkspaceKeyring: (workspaceId: string, key: SseCKeyConfig) => Promise<void>;

  // Refresh signal for tree
  treeRefreshNonce: number;
  triggerTreeRefresh: (bucket?: string, prefix?: string) => void;
  lastRefreshTarget: { bucket?: string; prefix?: string; nonce: number } | null;

  // Selected bucket & prefix for two-pane browser
  activeBucket: string | null;
  activePrefix: string;
  selectBucket: (bucket: string, prefix?: string) => void;
  setActivePrefix: (prefix: string) => void;

  // Selected node for inspector
  selectedNode: TreeNode | null;
  setSelectedNode: (node: TreeNode | null) => void;

  // Tabs & Editor
  tabs: OpenTab[];
  activeTabId: string | null;
  activeTab: OpenTab | null;
  setActiveTabId: (id: string | null) => void;
  openFileTab: (
    bucket: string,
    key: string,
    options?: {
      knownSize?: number;
      forceLarge?: boolean;
      overrideSseC?: SseCKeyConfig | null;
      skipDefaultSseC?: boolean;
    },
  ) => Promise<void>;
  updateTabContent: (tabId: string, content: string) => void;
  setTabMarkdownMode: (tabId: string, mode: 'preview' | 'raw' | 'split') => void;
  saveTab: (tabId: string, options?: { forceOverwrite?: boolean }) => Promise<void>;
  reloadTab: (tabId: string) => Promise<void>;
  resolveTabConflictKeepMine: (tabId: string) => Promise<void>;
  resolveTabConflictLoadRemote: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  closeOtherTabs: (tabId: string) => void;
  closeAllTabs: () => void;

  // Transfers
  transfers: TransferItem[];
  uploadFiles: (
    bucket: string,
    prefix: string,
    items: { file: File; relativePath?: string }[],
    options?: { sseCKey?: SseCKeyConfig | null },
  ) => Promise<void>;
  downloadFile: (
    bucket: string,
    key: string,
    options?: { overrideSseC?: SseCKeyConfig | null; skipDefaultSseC?: boolean },
  ) => Promise<void>;
  cancelTransfer: (id: string) => void;
  clearCompletedTransfers: () => void;

  // Inspector & Panels
  showInspector: boolean;
  setShowInspector: (v: boolean) => void;
  showTransfers: boolean;
  setShowTransfers: (v: boolean) => void;
  inspectorMeta: S3ObjectMeta | null;
  inspectorLoading: boolean;
  inspectorError: string | null;
  refreshInspectorMeta: (bucket: string, key: string, sseCKey?: SseCKeyConfig | null) => Promise<void>;

  // Routing & Views
  route: AppRoute;
  navigate: (route: AppRoute, options?: { replace?: boolean }) => void;

  // Navigation helpers & Modals
  openWorkspaceModal: (editingId?: string, unlockSessionOnly?: boolean) => void;
  closeWorkspaceModal: () => void;
  showLockModal: boolean;
  setShowLockModal: (v: boolean) => void;
  showImportExportModal: boolean;
  setShowImportExportModal: (v: boolean) => void;
  showCorsHelp: boolean;
  corsHelpError: string | null;
  openCorsHelp: (errorMsg?: string) => void;
  closeCorsHelp: () => void;

  // SSE-C Prompt
  sseCPrompt: SseCPromptState | null;
  promptForSseC: (opts: Omit<SseCPromptState, 'resolve' | 'availableKeys'>) => Promise<{ key?: SseCKeyConfig; saveToKeyring?: boolean; skip?: boolean } | null>;
  answerSseCPrompt: (result: { key?: SseCKeyConfig; saveToKeyring?: boolean; skip?: boolean } | null) => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const initialRoute = useMemo(() => parseHashRoute(window.location.hash), []);
  const [store, setStore] = useState<PersistedStore>(() => loadPersistedStore());
  const [masterPassphrase, setMasterPassphrase] = useState<string | null>(null);
  const [runtimeSecrets, setRuntimeSecrets] = useState<Record<string, WorkspaceSecrets>>({});
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(() => {
    const initial = loadPersistedStore();
    if (
      initialRoute.name === 'workbench' &&
      initialRoute.workspaceId &&
      initial.workspaces.some((w) => w.config.id === initialRoute.workspaceId)
    ) {
      return initialRoute.workspaceId;
    }
    return initial.activeWorkspaceId ?? initial.workspaces[0]?.config.id ?? null;
  });

  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [activeBucket, setActiveBucket] = useState<string | null>(() =>
    initialRoute.name === 'workbench' && initialRoute.bucket ? initialRoute.bucket : null,
  );
  const [activePrefix, setActivePrefix] = useState<string>(() =>
    initialRoute.name === 'workbench' && initialRoute.prefix ? initialRoute.prefix : '',
  );
  const lastPushedHashRef = useRef<string>(window.location.hash);
  const pendingDeepFileRef = useRef<{ bucket: string; key: string } | null>(
    initialRoute.name === 'workbench' && initialRoute.bucket && initialRoute.file
      ? { bucket: initialRoute.bucket, key: initialRoute.file }
      : null,
  );
  const hasSyncedInitialUrlRef = useRef(false);
  const [selectedNode, setSelectedNode] = useState<TreeNode | null>(null);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [showInspector, setShowInspector] = useState(false);
  const [showTransfers, setShowTransfers] = useState(false);
  const [inspectorMeta, setInspectorMeta] = useState<S3ObjectMeta | null>(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  const { route, navigate } = useAppRoute();
  const [showLockModal, setShowLockModal] = useState(false);
  const [showImportExportModal, setShowImportExportModal] = useState(false);
  const [corsHelpError, setCorsHelpError] = useState<string | null>(null);
  const [corsHelpOpen, setCorsHelpOpen] = useState(false);
  const [sseCPrompt, setSseCPrompt] = useState<SseCPromptState | null>(null);

  const [treeRefreshNonce, setTreeRefreshNonce] = useState(0);
  const [lastRefreshTarget, setLastRefreshTarget] = useState<{
    bucket?: string;
    prefix?: string;
    nonce: number;
  } | null>(null);

  const blobUrlsRef = useRef<Set<string>>(new Set());

  // Persist store changes
  useEffect(() => {
    try {
      savePersistedStore(store);
    } catch {
      // storage quota or private mode
    }
  }, [store]);

  // Revoke blob URLs on unmount
  useEffect(() => {
    const urls = blobUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = generateId();
    const item: ToastMessage = { ...toast, id };
    setToasts((prev) => [...prev.slice(-4), item]);
    const duration = toast.duration ?? (toast.type === 'error' ? 7000 : 4000);
    if (duration > 0) {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const vaultLocked = store.vault.enabled && masterPassphrase === null;

  const workspaces: ResolvedWorkspace[] = useMemo(() => {
    return store.workspaces.map((rec) => {
      const secrets = runtimeSecrets[rec.config.id] ?? rec.plainSecrets;
      const isLocked = Boolean(rec.encryptedSecrets && !secrets);
      const needsSessionSecrets = Boolean(rec.config.sessionOnlySecrets && !secrets);
      return {
        config: rec.config,
        secrets,
        isLocked,
        needsSessionSecrets,
      };
    });
  }, [store.workspaces, runtimeSecrets]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.config.id === activeWorkspaceId) ?? workspaces[0] ?? null,
    [workspaces, activeWorkspaceId],
  );

  // Build S3Client for active workspace
  const s3Client = useMemo(() => {
    if (!activeWorkspace || !activeWorkspace.secrets) return null;
    try {
      return createS3Client(activeWorkspace.config, activeWorkspace.secrets);
    } catch {
      return null;
    }
  }, [activeWorkspace]);

  const triggerTreeRefresh = useCallback((bucket?: string, prefix?: string) => {
    setTreeRefreshNonce((n) => {
      const next = n + 1;
      setLastRefreshTarget({ bucket, prefix, nonce: next });
      return next;
    });
  }, []);

  const selectBucket = useCallback((bucket: string, prefix = '') => {
    setActiveBucket(bucket);
    const clean = prefix ? (prefix.endsWith('/') ? prefix : `${prefix}/`) : '';
    setActivePrefix(clean);
    setActiveTabId(null);
    setSelectedNode(null);
  }, []);

  const selectWorkspace = useCallback((id: string) => {
    setActiveWorkspaceId(id);
    setStore((prev) => ({ ...prev, activeWorkspaceId: id }));
    setActiveBucket(null);
    setActivePrefix('');
    setActiveTabId(null);
    setSelectedNode(null);
    setInspectorMeta(null);
    setInspectorError(null);
  }, []);

  const unlockVault = useCallback(
    async (passphrase: string): Promise<boolean> => {
      const unlocked = await unlockVaultRecords(store, passphrase);
      if (!unlocked) return false;
      setMasterPassphrase(passphrase);
      setRuntimeSecrets((prev) => ({ ...prev, ...unlocked }));
      pushToast({ type: 'success', title: 'Vault unlocked' });
      return true;
    },
    [store, pushToast],
  );

  const lockVault = useCallback(() => {
    setMasterPassphrase(null);
    setRuntimeSecrets({});
    // Close any open tabs that depend on locked workspace secrets
    setTabs((prev) => {
      prev.forEach((t) => {
        if (t.blobUrl) {
          URL.revokeObjectURL(t.blobUrl);
          blobUrlsRef.current.delete(t.blobUrl);
        }
      });
      return [];
    });
    setActiveTabId(null);
    pushToast({ type: 'info', title: 'Vault locked', description: 'Secrets cleared from memory.' });
  }, [pushToast]);

  const enableVault = useCallback(
    async (passphrase: string) => {
      const nextStore = await enableVaultOnStore(store, passphrase, runtimeSecrets);
      setStore(nextStore);
      setMasterPassphrase(passphrase);
      // Keep runtime secrets populated so user stays unlocked
      const merged: Record<string, WorkspaceSecrets> = { ...runtimeSecrets };
      for (const rec of store.workspaces) {
        if (rec.plainSecrets && !merged[rec.config.id]) {
          merged[rec.config.id] = rec.plainSecrets;
        }
      }
      setRuntimeSecrets(merged);
      pushToast({
        type: 'success',
        title: 'Master passphrase enabled',
        description: 'Stored workspace secrets are now encrypted with AES-GCM.',
      });
    },
    [store, runtimeSecrets, pushToast],
  );

  const disableVault = useCallback(
    async (passphrase: string): Promise<boolean> => {
      const nextStore = await disableVaultOnStore(store, passphrase);
      if (!nextStore) return false;
      setStore(nextStore);
      setMasterPassphrase(null);
      pushToast({
        type: 'info',
        title: 'Master passphrase removed',
        description: 'Non-session workspace secrets are stored unencrypted in this browser.',
      });
      return true;
    },
    [store, pushToast],
  );

  const saveWorkspace = useCallback(
    async (config: WorkspaceConfig, secrets?: WorkspaceSecrets, isNew = false) => {
      let record: StoredWorkspaceRecord;
      if (config.sessionOnlySecrets || !secrets) {
        record = { config };
      } else if (store.vault.enabled && masterPassphrase) {
        const encryptedSecrets = await encryptJson(secrets, masterPassphrase);
        record = { config, encryptedSecrets };
      } else {
        record = { config, plainSecrets: secrets };
      }

      if (secrets) {
        setRuntimeSecrets((prev) => ({ ...prev, [config.id]: secrets }));
      } else if (config.sessionOnlySecrets) {
        // Keep existing runtime secrets only if editing without replacing
      }

      setStore((prev) => {
        const exists = prev.workspaces.some((w) => w.config.id === config.id);
        const workspaces = exists
          ? prev.workspaces.map((w) => (w.config.id === config.id ? record : w))
          : [...prev.workspaces, record];
        return {
          ...prev,
          workspaces,
          activeWorkspaceId: isNew ? config.id : prev.activeWorkspaceId ?? config.id,
        };
      });

      if (isNew || !activeWorkspaceId) {
        setActiveWorkspaceId(config.id);
      }
      pushToast({
        type: 'success',
        title: isNew ? `Workspace "${config.name}" created` : `Workspace "${config.name}" updated`,
      });
    },
    [store.vault.enabled, masterPassphrase, activeWorkspaceId, pushToast],
  );

  const deleteWorkspace = useCallback(
    (id: string) => {
      setStore((prev) => {
        const next = prev.workspaces.filter((w) => w.config.id !== id);
        const nextActive = prev.activeWorkspaceId === id ? next[0]?.config.id : prev.activeWorkspaceId;
        return { ...prev, workspaces: next, activeWorkspaceId: nextActive };
      });
      setRuntimeSecrets((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      setTabs((prev) => {
        const keep = prev.filter((t) => t.workspaceId !== id);
        prev
          .filter((t) => t.workspaceId === id && t.blobUrl)
          .forEach((t) => {
            URL.revokeObjectURL(t.blobUrl!);
            blobUrlsRef.current.delete(t.blobUrl!);
          });
        return keep;
      });
      if (activeWorkspaceId === id) {
        const fallback = store.workspaces.find((w) => w.config.id !== id)?.config.id ?? null;
        setActiveWorkspaceId(fallback);
      }
      pushToast({ type: 'info', title: 'Workspace deleted' });
    },
    [activeWorkspaceId, store.workspaces, pushToast],
  );

  const provideSessionSecrets = useCallback(
    (workspaceId: string, secrets: WorkspaceSecrets) => {
      setRuntimeSecrets((prev) => ({ ...prev, [workspaceId]: secrets }));
      pushToast({ type: 'success', title: 'Session credentials applied' });
    },
    [pushToast],
  );

  const importWorkspaces = useCallback(
    async (records: { config: WorkspaceConfig; secrets?: WorkspaceSecrets }[]) => {
      const storedRecords: StoredWorkspaceRecord[] = [];
      const newSecrets: Record<string, WorkspaceSecrets> = {};

      for (const item of records) {
        if (item.secrets) {
          newSecrets[item.config.id] = item.secrets;
        }
        if (item.config.sessionOnlySecrets || !item.secrets) {
          storedRecords.push({ config: item.config });
        } else if (store.vault.enabled && masterPassphrase) {
          const encryptedSecrets = await encryptJson(item.secrets, masterPassphrase);
          storedRecords.push({ config: item.config, encryptedSecrets });
        } else {
          storedRecords.push({ config: item.config, plainSecrets: item.secrets });
        }
      }

      setRuntimeSecrets((prev) => ({ ...prev, ...newSecrets }));
      setStore((prev) => {
        const workspaces = [...prev.workspaces, ...storedRecords];
        return {
          ...prev,
          workspaces,
          activeWorkspaceId: prev.activeWorkspaceId ?? storedRecords[0]?.config.id,
        };
      });
      if (!activeWorkspaceId && storedRecords[0]) {
        setActiveWorkspaceId(storedRecords[0].config.id);
      }
      pushToast({
        type: 'success',
        title: `Imported ${storedRecords.length} workspace${storedRecords.length === 1 ? '' : 's'}`,
      });
    },
    [store.vault.enabled, masterPassphrase, activeWorkspaceId, pushToast],
  );

  const addKeyToWorkspaceKeyring = useCallback(
    async (workspaceId: string, key: SseCKeyConfig) => {
      const rec = store.workspaces.find((w) => w.config.id === workspaceId);
      if (!rec) return;
      const existingSecrets = runtimeSecrets[workspaceId] ?? rec.plainSecrets;
      if (!existingSecrets) return;

      const keyring = existingSecrets.sseCKeyring ?? [];
      if (keyring.some((k) => k.format === key.format && k.value === key.value)) return;

      const updatedSecrets: WorkspaceSecrets = {
        ...existingSecrets,
        sseCKeyring: [...keyring, key],
      };
      setRuntimeSecrets((prev) => ({ ...prev, [workspaceId]: updatedSecrets }));

      if (!rec.config.sessionOnlySecrets) {
        let updatedRecord: StoredWorkspaceRecord;
        if (store.vault.enabled && masterPassphrase) {
          updatedRecord = {
            config: rec.config,
            encryptedSecrets: await encryptJson(updatedSecrets, masterPassphrase),
          };
        } else {
          updatedRecord = { config: rec.config, plainSecrets: updatedSecrets };
        }
        setStore((prev) => ({
          ...prev,
          workspaces: prev.workspaces.map((w) => (w.config.id === workspaceId ? updatedRecord : w)),
        }));
      }
    },
    [store.workspaces, store.vault.enabled, masterPassphrase, runtimeSecrets],
  );

  const promptForSseC = useCallback(
    (opts: Omit<SseCPromptState, 'resolve' | 'availableKeys'>) => {
      return new Promise<{ key?: SseCKeyConfig; saveToKeyring?: boolean; skip?: boolean } | null>(
        (resolve) => {
          const secrets = activeWorkspace?.secrets;
          const availableKeys: SseCKeyConfig[] = [];
          if (secrets?.defaultSseCKey) availableKeys.push(secrets.defaultSseCKey);
          if (secrets?.sseCKeyring) {
            for (const k of secrets.sseCKeyring) {
              if (!availableKeys.some((x) => x.id === k.id)) availableKeys.push(k);
            }
          }
          setSseCPrompt({ ...opts, availableKeys, resolve });
        },
      );
    },
    [activeWorkspace],
  );

  const answerSseCPrompt = useCallback(
    (result: { key?: SseCKeyConfig; saveToKeyring?: boolean; skip?: boolean } | null) => {
      setSseCPrompt((current) => {
        if (current) current.resolve(result);
        return null;
      });
    },
    [],
  );

  const openCorsHelp = useCallback((errorMsg?: string) => {
    setCorsHelpError(errorMsg ?? null);
    setCorsHelpOpen(true);
  }, []);

  const closeCorsHelp = useCallback(() => {
    setCorsHelpOpen(false);
  }, []);

  // Inspector metadata loader
  const refreshInspectorMeta = useCallback(
    async (bucket: string, key: string, sseCKey?: SseCKeyConfig | null) => {
      if (!s3Client || !activeWorkspace) return;
      setInspectorLoading(true);
      setInspectorError(null);
      try {
        const effectiveKey =
          sseCKey === null ? undefined : sseCKey ?? activeWorkspace.secrets?.defaultSseCKey;
        const resolved = await resolveSseC(effectiveKey);
        const meta = await headObjectMeta(s3Client, bucket, key, resolved);
        setInspectorMeta(meta);
      } catch (err) {
        const msg = formatS3Error(err);
        setInspectorError(msg);
      } finally {
        setInspectorLoading(false);
      }
    },
    [s3Client, activeWorkspace],
  );

  // Open a file into a tab
  const openFileTab = useCallback(
    async (
      bucket: string,
      key: string,
      options: {
        knownSize?: number;
        forceLarge?: boolean;
        overrideSseC?: SseCKeyConfig | null;
        skipDefaultSseC?: boolean;
      } = {},
    ) => {
      if (!s3Client || !activeWorkspace) return;
      const tabId = `${activeWorkspace.config.id}::${bucket}::${key}`;
      const name = getFileName(key);
      const existing = tabs.find((t) => t.id === tabId);
      if (
        existing &&
        options.overrideSseC === undefined &&
        !options.forceLarge &&
        !options.skipDefaultSseC &&
        !existing.error &&
        !existing.needsSseC &&
        !existing.largeFileWarning
      ) {
        setActiveTabId(tabId);
        return;
      }

      const limitMB = activeWorkspace.config.maxPreviewSizeMB || 5;
      const limitBytes = limitMB * 1024 * 1024;
      const category = detectPreviewCategory(name);
      const language = detectLanguage(name);

      if (!options.forceLarge && options.knownSize !== undefined && options.knownSize > limitBytes) {
        const warnTab: OpenTab = {
          id: tabId,
          workspaceId: activeWorkspace.config.id,
          bucket,
          key,
          name,
          category,
          language,
          loading: false,
          saving: false,
          size: options.knownSize,
          dirty: false,
          largeFileWarning: { size: options.knownSize, limitMB },
        };
        setTabs((prev) => {
          const exists = prev.some((t) => t.id === tabId);
          return exists ? prev.map((t) => (t.id === tabId ? warnTab : t)) : [...prev, warnTab];
        });
        setActiveTabId(tabId);
        return;
      }

      const sseCConfig =
        options.skipDefaultSseC
          ? undefined
          : options.overrideSseC === null
            ? undefined
            : options.overrideSseC ?? activeWorkspace.secrets?.defaultSseCKey;

      const loadingTab: OpenTab = {
        id: tabId,
        workspaceId: activeWorkspace.config.id,
        bucket,
        key,
        name,
        category,
        language,
        loading: true,
        saving: false,
        size: options.knownSize,
        sseCKey: sseCConfig,
        markdownMode: category === 'markdown' ? 'split' : undefined,
        dirty: false,
      };

      setTabs((prev) => {
        const exists = prev.some((t) => t.id === tabId);
        return exists ? prev.map((t) => (t.id === tabId ? loadingTab : t)) : [...prev, loadingTab];
      });
      setActiveTabId(tabId);

      try {
        const resolvedSseC = await resolveSseC(sseCConfig);
        const { bytes, meta } = await getObjectBytes(s3Client, bucket, key, resolvedSseC);

        const resolvedCategory = detectPreviewCategory(name, meta.contentType);
        const resolvedLanguage = detectLanguage(name, meta.contentType);

        if (
          resolvedCategory === 'image' ||
          resolvedCategory === 'pdf' ||
          resolvedCategory === 'audio' ||
          resolvedCategory === 'video'
        ) {
          const blob = new Blob([bytes as BlobPart], {
            type: meta.contentType || guessContentType(name),
          });
          const blobUrl = URL.createObjectURL(blob);
          blobUrlsRef.current.add(blobUrl);

          setTabs((prev) =>
            prev.map((t) => {
              if (t.id !== tabId) return t;
              if (t.blobUrl) {
                URL.revokeObjectURL(t.blobUrl);
                blobUrlsRef.current.delete(t.blobUrl);
              }
              return {
                ...t,
                category: resolvedCategory,
                language: resolvedLanguage,
                loading: false,
                blobUrl,
                size: meta.contentLength,
                etag: meta.etag,
                meta,
                sseCKey: sseCConfig,
              };
            }),
          );
          setInspectorMeta(meta);
          return;
        }

        if (resolvedCategory === 'binary' || isLikelyBinaryBuffer(bytes)) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === tabId
                ? {
                    ...t,
                    category: 'binary',
                    loading: false,
                    size: meta.contentLength,
                    etag: meta.etag,
                    meta,
                    sseCKey: sseCConfig,
                  }
                : t,
            ),
          );
          setInspectorMeta(meta);
          return;
        }

        const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  category: resolvedCategory,
                  language: resolvedLanguage,
                  loading: false,
                  originalContent: text,
                  currentContent: text,
                  size: meta.contentLength,
                  etag: meta.etag,
                  meta,
                  sseCKey: sseCConfig,
                  markdownMode: resolvedCategory === 'markdown' ? 'split' : undefined,
                  dirty: false,
                }
              : t,
          ),
        );
        setInspectorMeta(meta);
      } catch (err) {
        const msg = formatS3Error(err);
        const likelySseC = isLikelyWrongSseCKey(err, Boolean(sseCConfig));
        const isCors = isLikelyCorsOrNetworkError(err);

        // If default SSE-C was applied to an unencrypted object, note it clearly
        if (likelySseC) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === tabId
                ? {
                    ...t,
                    loading: false,
                    needsSseC: true,
                    error: msg,
                  }
                : t,
            ),
          );
        } else {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === tabId ? { ...t, loading: false, error: msg } : t,
            ),
          );
          if (isCors) {
            pushToast({
              type: 'error',
              title: 'CORS / Network Error',
              description: 'Could not read object from browser.',
              action: { label: 'CORS Guide', onClick: () => openCorsHelp(msg) },
            });
          }
        }
      }
    },
    [s3Client, activeWorkspace, tabs, pushToast, openCorsHelp],
  );

  const updateTabContent = useCallback((tabId: string, content: string) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === tabId
          ? { ...t, currentContent: content, dirty: content !== (t.originalContent ?? '') }
          : t,
      ),
    );
  }, []);

  const setTabMarkdownMode = useCallback((tabId: string, mode: 'preview' | 'raw' | 'split') => {
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, markdownMode: mode } : t)),
    );
  }, []);

  const reloadTab = useCallback(
    async (tabId: string) => {
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) return;
      await openFileTab(tab.bucket, tab.key, {
        forceLarge: true,
        overrideSseC: tab.sseCKey ?? null,
      });
    },
    [tabs, openFileTab],
  );

  const saveTab = useCallback(
    async (tabId: string, options: { forceOverwrite?: boolean } = {}) => {
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab || !s3Client || tab.currentContent === undefined) return;

      setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, saving: true } : t)));
      try {
        const resolvedSseC = await resolveSseC(tab.sseCKey);

        // ETag conflict detection before overwriting
        if (!options.forceOverwrite && tab.etag) {
          try {
            const remoteHead = await headObjectMeta(s3Client, tab.bucket, tab.key, resolvedSseC);
            if (remoteHead.etag && remoteHead.etag !== tab.etag) {
              // Fetch remote text to allow diff inspection
              let remoteContent: string | undefined;
              try {
                const remoteObj = await getObjectBytes(s3Client, tab.bucket, tab.key, resolvedSseC);
                remoteContent = new TextDecoder('utf-8', { fatal: false }).decode(remoteObj.bytes);
              } catch {
                // optional diff
              }
              setTabs((prev) =>
                prev.map((t) =>
                  t.id === tabId
                    ? {
                        ...t,
                        saving: false,
                        conflict: { remoteEtag: remoteHead.etag!, remoteContent },
                      }
                    : t,
                ),
              );
              return;
            }
          } catch {
            // If HEAD fails (e.g., object deleted), let PUT proceed or fail explicitly
          }
        }

        const putRes = await putTextObject(s3Client, tab.bucket, tab.key, tab.currentContent, {
          contentType: tab.meta?.contentType || guessContentType(tab.name),
          cacheControl: tab.meta?.cacheControl,
          contentDisposition: tab.meta?.contentDisposition,
          metadata: tab.meta?.metadata,
          sseC: resolvedSseC,
        });

        const newSize = new TextEncoder().encode(tab.currentContent).byteLength;
        const newEtag = putRes.etag ?? tab.etag;

        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  saving: false,
                  originalContent: t.currentContent,
                  dirty: false,
                  etag: newEtag,
                  size: newSize,
                  conflict: undefined,
                  meta: t.meta
                    ? {
                        ...t.meta,
                        etag: newEtag,
                        contentLength: newSize,
                        lastModified: Date.now(),
                      }
                    : undefined,
                }
              : t,
          ),
        );

        pushToast({
          type: 'success',
          title: `Saved ${tab.name}`,
          description: tab.sseCKey ? `Encrypted with SSE-C (${tab.sseCKey.label || 'key'})` : undefined,
        });
      } catch (err) {
        const msg = formatS3Error(err);
        setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, saving: false } : t)));
        pushToast({
          type: 'error',
          title: `Failed to save ${tab.name}`,
          description: msg,
          action: isLikelyCorsOrNetworkError(err)
            ? { label: 'CORS Guide', onClick: () => openCorsHelp(msg) }
            : undefined,
        });
      }
    },
    [tabs, s3Client, pushToast, openCorsHelp],
  );

  const resolveTabConflictKeepMine = useCallback(
    async (tabId: string) => {
      await saveTab(tabId, { forceOverwrite: true });
    },
    [saveTab],
  );

  const resolveTabConflictLoadRemote = useCallback((tabId: string) => {
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== tabId || !t.conflict) return t;
        const remote = t.conflict.remoteContent ?? t.originalContent ?? '';
        return {
          ...t,
          originalContent: remote,
          currentContent: remote,
          etag: t.conflict.remoteEtag,
          dirty: false,
          conflict: undefined,
        };
      }),
    );
  }, []);

  const closeTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        const target = prev.find((t) => t.id === tabId);
        if (target?.blobUrl) {
          URL.revokeObjectURL(target.blobUrl);
          blobUrlsRef.current.delete(target.blobUrl);
        }
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          const idx = prev.findIndex((t) => t.id === tabId);
          const fallback = next[Math.min(idx, next.length - 1)]?.id ?? null;
          setActiveTabId(fallback);
        }
        return next;
      });
    },
    [activeTabId],
  );

  const closeOtherTabs = useCallback((tabId: string) => {
    setTabs((prev) => {
      prev
        .filter((t) => t.id !== tabId && t.blobUrl)
        .forEach((t) => {
          URL.revokeObjectURL(t.blobUrl!);
          blobUrlsRef.current.delete(t.blobUrl!);
        });
      return prev.filter((t) => t.id === tabId);
    });
    setActiveTabId(tabId);
  }, []);

  const closeAllTabs = useCallback(() => {
    setTabs((prev) => {
      prev.forEach((t) => {
        if (t.blobUrl) {
          URL.revokeObjectURL(t.blobUrl);
          blobUrlsRef.current.delete(t.blobUrl);
        }
      });
      return [];
    });
    setActiveTabId(null);
  }, []);

  // Upload files with progress & abort
  const uploadFiles = useCallback(
    async (
      bucket: string,
      prefix: string,
      items: { file: File; relativePath?: string }[],
      options: { sseCKey?: SseCKeyConfig | null } = {},
    ) => {
      if (!s3Client || !activeWorkspace || items.length === 0) return;
      const effectiveSseC =
        options.sseCKey === null
          ? undefined
          : options.sseCKey ?? activeWorkspace.secrets?.defaultSseCKey;

      let resolvedSseC;
      try {
        resolvedSseC = await resolveSseC(effectiveSseC);
      } catch (err) {
        pushToast({ type: 'error', title: 'Invalid SSE-C Key', description: formatS3Error(err) });
        return;
      }

      setShowTransfers(true);
      const cleanPrefix = prefix ? (prefix.endsWith('/') ? prefix : `${prefix}/`) : '';

      const uploadTasks = items.map(({ file, relativePath }) => {
        const rel = (relativePath || file.name).replace(/^\/+/, '');
        const key = `${cleanPrefix}${rel}`;
        const id = generateId();
        const abortController = new AbortController();
        const transfer: TransferItem = {
          id,
          workspaceId: activeWorkspace.config.id,
          direction: 'upload',
          bucket,
          key,
          fileName: file.name,
          totalBytes: file.size,
          loadedBytes: 0,
          status: 'active',
          sseCLabel: resolvedSseC ? effectiveSseC?.label || 'AES256 SSE-C' : undefined,
          startedAt: Date.now(),
          abortController,
        };
        return { transfer, file, key, abortController };
      });

      setTransfers((prev) => [...uploadTasks.map((u) => u.transfer), ...prev]);

      await Promise.all(
        uploadTasks.map(async ({ transfer, file, key, abortController }) => {
          try {
            await uploadFileMultipart(s3Client, bucket, key, file, {
              contentType: file.type || guessContentType(file.name),
              sseC: resolvedSseC,
              abortController,
              onProgress: (loaded, total) => {
                setTransfers((prev) =>
                  prev.map((t) =>
                    t.id === transfer.id ? { ...t, loadedBytes: loaded, totalBytes: total } : t,
                  ),
                );
              },
            });
            setTransfers((prev) =>
              prev.map((t) =>
                t.id === transfer.id
                  ? {
                      ...t,
                      status: 'completed',
                      loadedBytes: file.size,
                      finishedAt: Date.now(),
                    }
                  : t,
              ),
            );
          } catch (err) {
            const aborted = abortController.signal.aborted;
            setTransfers((prev) =>
              prev.map((t) =>
                t.id === transfer.id
                  ? {
                      ...t,
                      status: aborted ? 'cancelled' : 'failed',
                      error: aborted ? 'Cancelled' : formatS3Error(err),
                      finishedAt: Date.now(),
                    }
                  : t,
              ),
            );
            if (!aborted) {
              pushToast({
                type: 'error',
                title: `Upload failed: ${file.name}`,
                description: formatS3Error(err),
              });
            }
          }
        }),
      );

      triggerTreeRefresh(bucket, cleanPrefix);
    },
    [s3Client, activeWorkspace, pushToast, triggerTreeRefresh],
  );

  // Download file with SSE-C support & retry prompt
  const downloadFile = useCallback(
    async (
      bucket: string,
      key: string,
      options: { overrideSseC?: SseCKeyConfig | null; skipDefaultSseC?: boolean } = {},
    ) => {
      if (!s3Client || !activeWorkspace) return;
      const fileName = getFileName(key);
      const sseCConfig =
        options.skipDefaultSseC
          ? undefined
          : options.overrideSseC === null
            ? undefined
            : options.overrideSseC ?? activeWorkspace.secrets?.defaultSseCKey;

      let resolvedSseC;
      try {
        resolvedSseC = await resolveSseC(sseCConfig);
      } catch (err) {
        pushToast({ type: 'error', title: 'Invalid SSE-C Key', description: formatS3Error(err) });
        return;
      }

      const id = generateId();
      const abortController = new AbortController();
      const transfer: TransferItem = {
        id,
        workspaceId: activeWorkspace.config.id,
        direction: 'download',
        bucket,
        key,
        fileName,
        totalBytes: 0,
        loadedBytes: 0,
        status: 'active',
        sseCLabel: resolvedSseC ? sseCConfig?.label || 'AES256 SSE-C' : undefined,
        startedAt: Date.now(),
        abortController,
      };
      setTransfers((prev) => [transfer, ...prev]);
      setShowTransfers(true);

      try {
        const { bytes, meta } = await getObjectBytes(
          s3Client,
          bucket,
          key,
          resolvedSseC,
          abortController.signal,
        );
        const blob = new Blob([bytes as BlobPart], {
          type: meta.contentType || 'application/octet-stream',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);

        setTransfers((prev) =>
          prev.map((t) =>
            t.id === id
              ? {
                  ...t,
                  status: 'completed',
                  totalBytes: bytes.byteLength,
                  loadedBytes: bytes.byteLength,
                  finishedAt: Date.now(),
                }
              : t,
          ),
        );
      } catch (err) {
        if (abortController.signal.aborted) {
          setTransfers((prev) =>
            prev.map((t) =>
              t.id === id ? { ...t, status: 'cancelled', error: 'Cancelled', finishedAt: Date.now() } : t,
            ),
          );
          return;
        }
        const msg = formatS3Error(err);
        setTransfers((prev) =>
          prev.map((t) =>
            t.id === id ? { ...t, status: 'failed', error: msg, finishedAt: Date.now() } : t,
          ),
        );

        if (isLikelyWrongSseCKey(err, Boolean(sseCConfig))) {
          const answer = await promptForSseC({
            title: 'SSE-C Key Required to Download',
            description: `Provide the encryption key for "${fileName}" (or retry without SSE-C).`,
            bucket,
            key,
            initialError: msg,
            allowSkip: true,
          });
          if (answer) {
            if (answer.key && answer.saveToKeyring) {
              await addKeyToWorkspaceKeyring(activeWorkspace.config.id, answer.key);
            }
            await downloadFile(bucket, key, {
              overrideSseC: answer.skip ? null : answer.key,
              skipDefaultSseC: answer.skip,
            });
          }
        } else {
          pushToast({
            type: 'error',
            title: `Download failed: ${fileName}`,
            description: msg,
          });
        }
      }
    },
    [s3Client, activeWorkspace, promptForSseC, addKeyToWorkspaceKeyring, pushToast],
  );

  const cancelTransfer = useCallback((id: string) => {
    setTransfers((prev) =>
      prev.map((t) => {
        if (t.id === id && t.status === 'active') {
          t.abortController?.abort();
          return { ...t, status: 'cancelled', error: 'Cancelled', finishedAt: Date.now() };
        }
        return t;
      }),
    );
  }, []);

  const clearCompletedTransfers = useCallback(() => {
    setTransfers((prev) => prev.filter((t) => t.status === 'active' || t.status === 'queued'));
  }, []);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId],
  );

  // Sync inspector meta when active tab changes and inspector is open
  useEffect(() => {
    if (activeTab?.meta) {
      setInspectorMeta(activeTab.meta);
      setInspectorError(null);
    }
  }, [activeTab]);

  // Open deep-linked ?file=... once s3Client is ready
  useEffect(() => {
    if (!s3Client || !activeWorkspace || !pendingDeepFileRef.current) return;
    const target = pendingDeepFileRef.current;
    pendingDeepFileRef.current = null;
    void openFileTab(target.bucket, target.key);
  }, [s3Client, activeWorkspace, openFileTab]);

  // Reflect current workspace / bucket / prefix / active file into the address bar hash
  useEffect(() => {
    if (route.name !== 'workbench') return;
    if (!activeWorkspace) return;
    // Wait until a deep-linked file has been consumed so we don't wipe ?file= before it opens
    if (pendingDeepFileRef.current) return;

    const targetHash = routeToHash({
      name: 'workbench',
      workspaceId: activeWorkspace.config.id,
      bucket: activeBucket ?? undefined,
      prefix: activePrefix || undefined,
      file: activeTab?.key,
    });

    if (window.location.hash !== targetHash) {
      lastPushedHashRef.current = targetHash;
      if (!hasSyncedInitialUrlRef.current) {
        hasSyncedInitialUrlRef.current = true;
        window.history.replaceState(null, '', targetHash);
      } else {
        window.history.pushState(null, '', targetHash);
      }
    } else {
      hasSyncedInitialUrlRef.current = true;
      lastPushedHashRef.current = targetHash;
    }
  }, [route.name, activeWorkspace, activeBucket, activePrefix, activeTab?.key]);

  // Handle browser Back/Forward or pasted URL hash changes
  useEffect(() => {
    if (route.name !== 'workbench') return;
    const currentHash = window.location.hash;
    if (currentHash === lastPushedHashRef.current) return;
    lastPushedHashRef.current = currentHash;

    if (
      route.workspaceId &&
      workspaces.some((w) => w.config.id === route.workspaceId) &&
      route.workspaceId !== activeWorkspaceId
    ) {
      setActiveWorkspaceId(route.workspaceId);
      setStore((prev) => ({ ...prev, activeWorkspaceId: route.workspaceId }));
    }

    if (route.bucket !== undefined && route.bucket !== activeBucket) {
      setActiveBucket(route.bucket);
    }

    const nextPrefix = route.prefix ?? '';
    if (nextPrefix !== activePrefix) {
      setActivePrefix(nextPrefix);
    }

    if (route.file && route.bucket) {
      if (s3Client && activeWorkspace) {
        void openFileTab(route.bucket, route.file);
      } else {
        pendingDeepFileRef.current = { bucket: route.bucket, key: route.file };
      }
    } else if (route.bucket) {
      setActiveTabId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  // Global keyboard shortcuts (Ctrl/Cmd+S)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeTab && (activeTab.category === 'code' || activeTab.category === 'markdown')) {
          e.preventDefault();
          void saveTab(activeTab.id);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeTab, saveTab]);

  const value: AppContextValue = {
    store,
    vaultLocked,
    masterPassphrase,
    workspaces,
    activeWorkspaceId: activeWorkspace?.config.id ?? null,
    activeWorkspace,
    s3Client,
    unlockVault,
    lockVault,
    enableVault,
    disableVault,
    selectWorkspace,
    saveWorkspace,
    deleteWorkspace,
    provideSessionSecrets,
    importWorkspaces,
    addKeyToWorkspaceKeyring,
    treeRefreshNonce,
    triggerTreeRefresh,
    lastRefreshTarget,
    activeBucket,
    activePrefix,
    selectBucket,
    setActivePrefix,
    selectedNode,
    setSelectedNode,
    tabs,
    activeTabId,
    activeTab,
    setActiveTabId,
    openFileTab,
    updateTabContent,
    setTabMarkdownMode,
    saveTab,
    reloadTab,
    resolveTabConflictKeepMine,
    resolveTabConflictLoadRemote,
    closeTab,
    closeOtherTabs,
    closeAllTabs,
    transfers,
    uploadFiles,
    downloadFile,
    cancelTransfer,
    clearCompletedTransfers,
    showInspector,
    setShowInspector,
    showTransfers,
    setShowTransfers,
    inspectorMeta,
    inspectorLoading,
    inspectorError,
    refreshInspectorMeta,
    route,
    navigate,
    openWorkspaceModal: (editingId, unlockSessionOnly) => {
      if (!editingId) {
        navigate({ name: 'workspace-new' });
      } else if (unlockSessionOnly) {
        navigate({ name: 'workspace-unlock', workspaceId: editingId });
      } else {
        navigate({ name: 'workspace-edit', workspaceId: editingId });
      }
    },
    closeWorkspaceModal: () => navigate({ name: 'workbench' }),
    showLockModal,
    setShowLockModal,
    showImportExportModal,
    setShowImportExportModal,
    showCorsHelp: corsHelpOpen,
    corsHelpError,
    openCorsHelp,
    closeCorsHelp,
    sseCPrompt,
    promptForSseC,
    answerSseCPrompt,
    toasts,
    pushToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
