import type { SseCKeyConfig } from './workspace';

export type TreeNodeKind = 'bucket' | 'folder' | 'file';

export interface TreeNode {
  /** Unique key within workspace: `b:<bucket>`, `p:<bucket>/<prefix>`, `f:<bucket>/<key>` */
  id: string;
  kind: TreeNodeKind;
  name: string;
  bucket: string;
  /** For folders: trailing slash prefix (e.g. "logs/2026/"). For files: full key. For buckets: "" */
  key: string;
  size?: number;
  lastModified?: number;
  etag?: string;
  storageClass?: string;
  /** True if this bucket/folder has already fetched its children */
  loaded?: boolean;
  loading?: boolean;
  error?: string;
  hasMore?: boolean;
  continuationToken?: string;
}

export interface S3ObjectMeta {
  bucket: string;
  key: string;
  contentType: string;
  contentLength: number;
  etag?: string;
  lastModified?: number;
  cacheControl?: string;
  contentDisposition?: string;
  contentEncoding?: string;
  storageClass?: string;
  serverSideEncryption?: string;
  sseCustomerAlgorithm?: string;
  sseCustomerKeyMD5?: string;
  versionId?: string;
  metadata: Record<string, string>;
}

export interface ResolvedSseC {
  algorithm: 'AES256';
  keyBase64: string;
  md5Base64: string;
  label?: string;
  source?: SseCKeyConfig;
}

export type PreviewCategory = 'code' | 'markdown' | 'image' | 'pdf' | 'audio' | 'video' | 'binary';

export interface OpenTab {
  id: string; // `<workspaceId>::<bucket>::<key>`
  workspaceId: string;
  bucket: string;
  key: string;
  name: string;
  category: PreviewCategory;
  language: string;
  loading: boolean;
  saving: boolean;
  error?: string;
  /** Requires SSE-C key prompt to open */
  needsSseC?: boolean;
  /** Warn user before downloading large file into memory */
  largeFileWarning?: {
    size: number;
    limitMB: number;
  };
  /** Text content loaded from S3 */
  originalContent?: string;
  currentContent?: string;
  /** Blob URL for image/pdf/audio/video previews */
  blobUrl?: string;
  /** Raw bytes size */
  size?: number;
  etag?: string;
  meta?: S3ObjectMeta;
  /** Effective SSE-C key used to read/write this tab */
  sseCKey?: SseCKeyConfig;
  /** Markdown view mode */
  markdownMode?: 'preview' | 'raw' | 'split';
  dirty: boolean;
  conflict?: {
    remoteEtag: string;
    remoteContent?: string;
  };
}

export type TransferDirection = 'upload' | 'download';
export type TransferStatus = 'queued' | 'active' | 'completed' | 'failed' | 'cancelled';

export interface TransferItem {
  id: string;
  workspaceId: string;
  direction: TransferDirection;
  bucket: string;
  key: string;
  fileName: string;
  totalBytes: number;
  loadedBytes: number;
  status: TransferStatus;
  error?: string;
  sseCLabel?: string;
  startedAt: number;
  finishedAt?: number;
  abortController?: AbortController;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  duration?: number;
}

export interface SearchResultItem {
  bucket: string;
  key: string;
  name: string;
  size?: number;
  lastModified?: number;
  etag?: string;
}
