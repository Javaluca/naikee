export type ThemeMode = 'dark' | 'light' | 'system';

export type AuthType = 'access-key' | 'anonymous' | 'sts-oidc';

export type SseCKeyFormat = 'base64' | 'hex' | 'passphrase';

export interface SseCKeyConfig {
  id: string;
  label: string;
  format: SseCKeyFormat;
  value: string;
}

export interface AccessKeyAuth {
  type: 'access-key';
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

export interface AnonymousAuth {
  type: 'anonymous';
}

export interface StsOidcAuth {
  type: 'sts-oidc';
  roleArn: string;
  providerUrl?: string;
  note?: string;
}

export type AuthConfig = AccessKeyAuth | AnonymousAuth | StsOidcAuth;

export interface WorkspaceSecrets {
  auth: AuthConfig;
  defaultSseCKey?: SseCKeyConfig;
  sseCKeyring?: SseCKeyConfig[];
}

export interface WorkspaceConfig {
  id: string;
  name: string;
  color: string;
  endpoint: string;
  region: string;
  forcePathStyle: boolean;
  defaultBucket?: string;
  defaultPrefix?: string;
  sessionOnlySecrets: boolean;
  maxPreviewSizeMB: number;
  authType: AuthType;
  /** Non-secret public hint for access key mode so users can identify the account */
  accessKeyHint?: string;
  /** Whether a default SSE-C key is configured on this workspace */
  hasDefaultSseC?: boolean;
  defaultSseCLabel?: string;
  createdAt: number;
  updatedAt: number;
}

/** Envelope stored in localStorage / IndexedDB */
export interface EncryptedBlob {
  v: 1;
  alg: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string; // base64
  iv: string;   // base64
  ct: string;   // base64
}

export interface StoredWorkspaceRecord {
  config: WorkspaceConfig;
  /** Present when sessionOnlySecrets is false and vault is NOT locked */
  plainSecrets?: WorkspaceSecrets;
  /** Present when sessionOnlySecrets is false and vault IS locked with master passphrase */
  encryptedSecrets?: EncryptedBlob;
}

export interface VaultMeta {
  enabled: boolean;
  /** Encrypted verifier JSON string ("naikee-vault-ok") to verify passphrase quickly */
  verifier?: EncryptedBlob;
  updatedAt: number;
}

export interface PersistedStore {
  version: 1;
  vault: VaultMeta;
  workspaces: StoredWorkspaceRecord[];
  activeWorkspaceId?: string;
}

export interface ResolvedWorkspace {
  config: WorkspaceConfig;
  /** Present when unlocked or entered for this session */
  secrets?: WorkspaceSecrets;
  /** True when secrets are stored encrypted and need master passphrase */
  isLocked: boolean;
  /** True when secrets are missing because workspace is session-only */
  needsSessionSecrets: boolean;
}
