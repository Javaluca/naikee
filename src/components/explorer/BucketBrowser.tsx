import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronRight,
  Copy,
  Database,
  Download,
  FileCode2,
  FileImage,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  Info,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  StopCircle,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isLikelyCorsOrNetworkError } from '../../lib/corsSnippets';
import {
  detectPreviewCategory,
  formatBytes,
  formatRelativeTime,
  getParentPrefix,
} from '../../lib/fileTypes';
import {
  copyObjectS3,
  createEmptyFolder,
  deleteObjectsS3,
  formatS3Error,
  listAllKeysUnderPrefix,
  listFolderContents,
  moveFolderS3,
  moveObjectS3,
  putTextObject,
  searchBucketRecursive,
} from '../../lib/s3Client';
import { resolveSseC } from '../../lib/ssec';
import type { SearchResultItem, TreeNode } from '../../types/s3';
import type { SseCKeyConfig } from '../../types/workspace';
import { FileActionModals, type FileActionDialog } from '../modals/FileActionModals';

interface ContextMenuState {
  x: number;
  y: number;
  node: TreeNode;
}

function getFileIcon(name: string) {
  const cat = detectPreviewCategory(name);
  if (cat === 'image') return <FileImage className="w-4 h-4 text-text-muted shrink-0" strokeWidth={1.6} />;
  if (cat === 'code') return <FileCode2 className="w-4 h-4 text-text-muted shrink-0" strokeWidth={1.6} />;
  return <FileText className="w-4 h-4 text-text-muted shrink-0" strokeWidth={1.6} />;
}

async function readDroppedEntries(
  dataTransfer: DataTransfer,
): Promise<{ file: File; relativePath?: string }[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const results: { file: File; relativePath?: string }[] = [];

  const traverseEntry = async (entry: FileSystemEntry, pathPrefix = ''): Promise<void> => {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File>((resolve, reject) => fileEntry.file(resolve, reject));
      results.push({ file, relativePath: `${pathPrefix}${file.name}` });
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => {
        const all: FileSystemEntry[] = [];
        const readBatch = () => {
          reader.readEntries((batch) => {
            if (batch.length === 0) resolve(all);
            else {
              all.push(...batch);
              readBatch();
            }
          }, reject);
        };
        readBatch();
      });
      for (const child of entries) {
        await traverseEntry(child, `${pathPrefix}${entry.name}/`);
      }
    }
  };

  const fsEntries = items
    .map((i) => (typeof i.webkitGetAsEntry === 'function' ? i.webkitGetAsEntry() : null))
    .filter((e): e is FileSystemEntry => e !== null);

  if (fsEntries.length > 0) {
    for (const entry of fsEntries) {
      await traverseEntry(entry);
    }
    return results;
  }

  return Array.from(dataTransfer.files).map((file) => ({ file }));
}

export function BucketBrowser() {
  const {
    activeWorkspace,
    s3Client,
    activeBucket,
    activePrefix,
    setActivePrefix,
    openFileTab,
    downloadFile,
    uploadFiles,
    setSelectedNode,
    setShowInspector,
    refreshInspectorMeta,
    openCorsHelp,
    pushToast,
    lastRefreshTarget,
  } = useApp();

  const [folders, setFolders] = useState<TreeNode[]>([]);
  const [files, setFiles] = useState<TreeNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [continuationToken, setContinuationToken] = useState<string | undefined>();
  const [error, setError] = useState<{ message: string; cors?: boolean } | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedDeepKey, setSelectedDeepKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [deepMode, setDeepMode] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scannedCount, setScannedCount] = useState(0);
  const [deepResults, setDeepResults] = useState<SearchResultItem[]>([]);
  const [deepTruncated, setDeepTruncated] = useState(false);
  const scanAbortRef = useRef<AbortController | null>(null);

  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [dialog, setDialog] = useState<FileActionDialog | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [contextMenu]);

  const loadListing = useCallback(
    async (appendToken?: string) => {
      if (!s3Client || !activeBucket) {
        setFolders([]);
        setFiles([]);
        return;
      }

      if (appendToken) setLoadingMore(true);
      else {
        setLoading(true);
        setSelectedIds(new Set());
      }
      setError(null);

      try {
        const res = await listFolderContents(s3Client, activeBucket, activePrefix, appendToken);
        if (appendToken) {
          setFolders((prev) => [...prev, ...res.folders]);
          setFiles((prev) => [...prev, ...res.files]);
        } else {
          setFolders(res.folders);
          setFiles(res.files);
        }
        setHasMore(res.hasMore);
        setContinuationToken(res.continuationToken);
      } catch (err) {
        const msg = formatS3Error(err);
        setError({ message: msg, cors: isLikelyCorsOrNetworkError(err) });
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [s3Client, activeBucket, activePrefix],
  );

  useEffect(() => {
    scanAbortRef.current?.abort();
    setDeepMode(false);
    setDeepResults([]);
    setScanning(false);
    void loadListing();
  }, [loadListing]);

  useEffect(() => {
    if (!lastRefreshTarget || !activeBucket) return;
    if (lastRefreshTarget.bucket === activeBucket) {
      void loadListing();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastRefreshTarget?.nonce]);

  const runDeepSearch = async () => {
    if (!s3Client || !activeBucket) return;
    scanAbortRef.current?.abort();
    const ac = new AbortController();
    scanAbortRef.current = ac;

    setDeepMode(true);
    setScanning(true);
    setScannedCount(0);
    setDeepResults([]);
    setDeepTruncated(false);

    try {
      const res = await searchBucketRecursive(s3Client, activeBucket, searchQuery, activePrefix, {
        signal: ac.signal,
        onProgress: (count, matches) => {
          setScannedCount(count);
          setDeepResults(matches);
        },
      });
      setScannedCount(res.scanned);
      setDeepResults(res.matches);
      setDeepTruncated(res.truncated);
    } catch (err) {
      if (!ac.signal.aborted) {
        pushToast({ type: 'error', title: 'Bucket search failed', description: formatS3Error(err) });
      }
    } finally {
      setScanning(false);
    }
  };

  const stopDeepSearch = () => {
    scanAbortRef.current?.abort();
    setScanning(false);
  };

  const clearSearch = () => {
    scanAbortRef.current?.abort();
    setSearchQuery('');
    setDeepMode(false);
    setDeepResults([]);
    setScanning(false);
  };

  const promptUpload = (prefix: string, items: { file: File; relativePath?: string }[]) => {
    if (!activeBucket || items.length === 0) return;
    setDialog({ kind: 'upload-options', bucket: activeBucket, prefix, items });
  };

  const handleDrop = async (e: React.DragEvent, targetPrefix: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverKey(null);
    const items = await readDroppedEntries(e.dataTransfer);
    promptUpload(targetPrefix, items);
  };

  // Action handlers
  const handleCreateFile = async (bucket: string, key: string, sseCKey?: SseCKeyConfig | null) => {
    if (!s3Client) return;
    const resolved = await resolveSseC(sseCKey ?? undefined);
    await putTextObject(s3Client, bucket, key, '', { sseC: resolved });
    await loadListing();
    await openFileTab(bucket, key, { overrideSseC: sseCKey ?? null });
    pushToast({ type: 'success', title: `Created ${key}` });
  };

  const handleCreateFolder = async (bucket: string, folderKey: string) => {
    if (!s3Client) return;
    await createEmptyFolder(s3Client, bucket, folderKey);
    await loadListing();
    pushToast({ type: 'success', title: `Created folder ${folderKey}` });
  };

  const handleRenameMove = async (
    node: TreeNode,
    destBucket: string,
    destKey: string,
    sseC: { source?: SseCKeyConfig | null; dest?: SseCKeyConfig | null },
  ) => {
    if (!s3Client) return;
    const sourceSseC = await resolveSseC(sseC.source ?? undefined);
    const destSseC = await resolveSseC(sseC.dest ?? undefined);
    if (node.kind === 'folder') {
      await moveFolderS3(s3Client, node.bucket, node.key, destKey, { sourceSseC, destSseC });
    } else {
      await moveObjectS3(s3Client, node.bucket, node.key, destBucket, destKey, {
        sourceSseC,
        destSseC,
      });
    }
    await loadListing();
    pushToast({ type: 'success', title: 'Moved / renamed' });
  };

  const handleCopy = async (
    node: TreeNode,
    destBucket: string,
    destKey: string,
    sseC: { source?: SseCKeyConfig | null; dest?: SseCKeyConfig | null },
  ) => {
    if (!s3Client) return;
    const sourceSseC = await resolveSseC(sseC.source ?? undefined);
    const destSseC = await resolveSseC(sseC.dest ?? undefined);
    await copyObjectS3(s3Client, node.bucket, node.key, destBucket, destKey, {
      sourceSseC,
      destSseC,
    });
    await loadListing();
    pushToast({ type: 'success', title: `Copied to ${destBucket}/${destKey}` });
  };

  const handleDelete = async (nodes: TreeNode[]) => {
    if (!s3Client) return;
    const byBucket: Record<string, string[]> = {};
    for (const n of nodes) {
      if (!byBucket[n.bucket]) byBucket[n.bucket] = [];
      if (n.kind === 'folder') {
        const nested = await listAllKeysUnderPrefix(s3Client, n.bucket, n.key);
        byBucket[n.bucket].push(...nested, n.key);
      } else if (n.kind === 'file') {
        byBucket[n.bucket].push(n.key);
      }
    }
    for (const [bucket, keys] of Object.entries(byBucket)) {
      await deleteObjectsS3(s3Client, bucket, Array.from(new Set(keys)));
    }
    setSelectedIds(new Set());
    await loadListing();
    pushToast({ type: 'success', title: `Deleted ${nodes.length} item${nodes.length === 1 ? '' : 's'}` });
  };

  if (!activeWorkspace) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-bg-base text-center select-none">
        <span className="text-[12.5px] text-text-muted">Connect a workspace to browse S3 buckets.</span>
      </div>
    );
  }

  if (!activeBucket) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-bg-base text-center gap-2 select-none">
        <Database className="w-7 h-7 text-text-muted/50" strokeWidth={1.5} />
        <span className="text-[12.5px] text-text-muted">Select a bucket on the left to browse its folders and files.</span>
      </div>
    );
  }

  // Breadcrumbs
  const segments = activePrefix ? activePrefix.split('/').filter(Boolean) : [];
  const needle = searchQuery.trim().toLowerCase();

  const visibleFolders = needle
    ? folders.filter((f) => f.name.toLowerCase().includes(needle))
    : folders;
  const visibleFiles = needle
    ? files.filter((f) => f.name.toLowerCase().includes(needle))
    : files;
  const allRows: TreeNode[] = [...visibleFolders, ...visibleFiles];

  const allSelected = allRows.length > 0 && allRows.every((r) => selectedIds.has(r.id));
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(allRows.map((r) => r.id)));
    }
  };
  const toggleRowSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedNodes = allRows.filter((r) => selectedIds.has(r.id));

  return (
    <div
      className={`flex-1 flex flex-col min-h-0 bg-bg-base relative ${
        dragOverKey === '__root__' ? 'ring-2 ring-inset ring-accent bg-accent-soft/30' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOverKey('__root__');
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOverKey(null);
      }}
      onDrop={(e) => void handleDrop(e, activePrefix)}
    >
      {/* Hidden upload inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            promptUpload(activePrefix, Array.from(e.target.files).map((file) => ({ file })));
          }
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            promptUpload(
              activePrefix,
              Array.from(e.target.files).map((file) => ({
                file,
                relativePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
              })),
            );
          }
          e.target.value = '';
        }}
      />

      {/* Breadcrumb & actions bar */}
      <div className="px-4 py-2 border-b border-border-subtle flex items-center justify-between gap-3 flex-wrap shrink-0 bg-bg-base">
        <div className="flex items-center gap-1 min-w-0 text-[12px] font-mono">
          {activePrefix && (
            <button
              type="button"
              onClick={() => setActivePrefix(getParentPrefix(activePrefix))}
              title="Go up one folder"
              className="p-1 mr-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover"
            >
              <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivePrefix('')}
            className={`px-1.5 py-0.5 rounded hover:bg-bg-hover transition-colors ${
              segments.length === 0 ? 'font-semibold text-text-primary' : 'text-text-secondary'
            }`}
          >
            {activeBucket}
          </button>
          {segments.map((seg, idx) => {
            const path = `${segments.slice(0, idx + 1).join('/')}/`;
            const isLast = idx === segments.length - 1;
            return (
              <React.Fragment key={path}>
                <ChevronRight className="w-3.5 h-3.5 text-text-muted/60 shrink-0" />
                <button
                  type="button"
                  onClick={() => setActivePrefix(path)}
                  className={`px-1.5 py-0.5 rounded truncate max-w-[180px] hover:bg-bg-hover transition-colors ${
                    isLast ? 'font-semibold text-text-primary' : 'text-text-secondary'
                  }`}
                >
                  {seg}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setDialog({ kind: 'new-file', bucket: activeBucket, prefix: activePrefix })}
            className="flex items-center gap-1 px-2 py-1 rounded border border-border-strong bg-bg-input text-[11.5px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <FilePlus className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">New file</span>
          </button>
          <button
            type="button"
            onClick={() => setDialog({ kind: 'new-folder', bucket: activeBucket, prefix: activePrefix })}
            className="flex items-center gap-1 px-2 py-1 rounded border border-border-strong bg-bg-input text-[11.5px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">New folder</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-accent text-accent-fg text-[11.5px] font-medium hover:bg-accent-hover transition-colors"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Upload</span>
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            title="Upload folder"
            className="p-1.5 rounded border border-border-strong bg-bg-input text-text-secondary hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => void loadListing()}
            title="Refresh"
            className="p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Search & bulk action bar */}
      <div className="px-4 py-2 border-b border-border-subtle flex items-center justify-between gap-3 shrink-0 bg-bg-surface/40">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value && deepMode) setDeepMode(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  void runDeepSearch();
                }
              }}
              placeholder="Filter current folder or press Enter to scan bucket…"
              className="w-full pl-8 pr-7 py-1 rounded border border-border-strong bg-bg-input text-[12px] text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
            />
            {(searchQuery || deepMode) && (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {scanning ? (
            <button
              type="button"
              onClick={stopDeepSearch}
              className="flex items-center gap-1 px-2.5 py-1 rounded border border-danger/40 text-danger text-[11.5px] font-medium hover:bg-danger/10 shrink-0"
            >
              <StopCircle className="w-3.5 h-3.5" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runDeepSearch()}
              className="px-2.5 py-1 rounded border border-border-strong bg-bg-input text-[11.5px] text-text-secondary hover:text-text-primary hover:bg-bg-hover shrink-0"
            >
              Search bucket
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11.5px] text-text-muted tabular-nums">
          {selectedNodes.length > 0 ? (
            <div className="flex items-center gap-2">
              <span className="text-text-primary font-medium">{selectedNodes.length} selected</span>
              <button
                type="button"
                onClick={() => setDialog({ kind: 'delete', nodes: selectedNodes })}
                className="flex items-center gap-1 px-2 py-0.5 rounded border border-danger/40 text-danger hover:bg-danger/10 font-medium"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            </div>
          ) : deepMode ? (
            <span>
              {scanning ? 'Scanning… ' : ''}
              {scannedCount.toLocaleString()} scanned · {deepResults.length} match{deepResults.length === 1 ? '' : 'es'}
            </span>
          ) : (
            <span>
              {visibleFolders.length} folder{visibleFolders.length === 1 ? '' : 's'} · {visibleFiles.length} file{visibleFiles.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </div>

      {/* Content table */}
      <div className="flex-1 overflow-auto min-h-0">
        {loading && !deepMode && (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-text-muted">
            <Loader2 className="w-4 h-4 animate-spin text-accent" />
            Loading {activeBucket}/{activePrefix}…
          </div>
        )}

        {error && !deepMode && (
          <div className="m-6 p-4 rounded-md border border-danger/30 bg-danger/10 text-[12px] text-danger max-w-xl space-y-2">
            <div className="font-medium break-words">{error.message}</div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => void loadListing()} className="underline font-medium">
                Retry
              </button>
              {error.cors && (
                <button
                  type="button"
                  onClick={() => openCorsHelp(error.message)}
                  className="underline font-medium"
                >
                  CORS guide
                </button>
              )}
            </div>
          </div>
        )}

        {/* Deep recursive search results */}
        {deepMode && (
          <table className="w-full text-left border-collapse text-[12.5px]">
            <thead className="sticky top-0 bg-bg-surface border-b border-border-subtle text-[11px] font-medium text-text-muted select-none z-10">
              <tr>
                <th className="py-2 pl-4 pr-3 font-medium">Object key</th>
                <th className="py-2 px-3 font-medium w-28 text-right">Size</th>
                <th className="py-2 pl-3 pr-4 font-medium w-36 text-right">Modified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {deepResults.map((item) => {
                const isSelected = selectedDeepKey === item.key;
                return (
                  <tr
                    key={item.key}
                    onClick={() => {
                      setSelectedDeepKey(item.key);
                      setSelectedNode({
                        id: `f:${item.bucket}/${item.key}`,
                        kind: 'file',
                        name: item.name,
                        bucket: item.bucket,
                        key: item.key,
                        size: item.size,
                        lastModified: item.lastModified,
                        etag: item.etag,
                      });
                    }}
                    onDoubleClick={() =>
                      void openFileTab(item.bucket, item.key, { knownSize: item.size })
                    }
                    className={`cursor-pointer select-none transition-colors ${
                      isSelected ? 'bg-bg-active' : 'hover:bg-bg-hover/70'
                    }`}
                  >
                    <td className="py-2 pl-4 pr-3 font-mono text-[12px] text-text-primary flex items-center gap-2">
                      {getFileIcon(item.name)}
                      <span className="truncate">{item.key}</span>
                    </td>
                    <td className="py-2 px-3 text-right text-text-muted tabular-nums text-[12px]">
                      {formatBytes(item.size)}
                    </td>
                    <td className="py-2 pl-3 pr-4 text-right text-text-muted tabular-nums text-[12px]">
                      {formatRelativeTime(item.lastModified)}
                    </td>
                  </tr>
                );
              })}
              {!scanning && deepResults.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-16 text-center text-[12px] text-text-muted">
                    No matching files found across {scannedCount.toLocaleString()} scanned objects.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
        {deepMode && deepTruncated && (
          <div className="px-4 py-2 text-[11px] text-warning border-t border-border-subtle">
            Results truncated — narrow your search query or navigate into a subfolder first.
          </div>
        )}

        {/* Normal folder/file table */}
        {!deepMode && !loading && !error && (
          <table className="w-full text-left border-collapse text-[12.5px]">
            <thead className="sticky top-0 bg-bg-surface border-b border-border-subtle text-[11px] font-medium text-text-muted select-none z-10">
              <tr>
                <th className="py-2 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all"
                    className="accent-accent align-middle"
                  />
                </th>
                <th className="py-2 px-2 font-medium">Name</th>
                <th className="py-2 px-3 font-medium w-28 text-right">Size</th>
                <th className="py-2 px-3 font-medium w-36 text-right">Modified</th>
                <th className="py-2 pl-2 pr-4 font-medium w-32 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {allRows.map((node) => {
                const isSelected = selectedIds.has(node.id);
                const isDragTarget = dragOverKey === node.id;
                return (
                  <tr
                    key={node.id}
                    onClick={(e) => {
                      setSelectedNode(node);
                      if (node.kind === 'folder') {
                        setActivePrefix(node.key);
                      } else if (e.ctrlKey || e.metaKey) {
                        toggleRowSelect(node.id);
                      } else {
                        setSelectedIds(new Set([node.id]));
                      }
                    }}
                    onDoubleClick={() => {
                      if (node.kind === 'file') {
                        void openFileTab(node.bucket, node.key, { knownSize: node.size });
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setSelectedNode(node);
                      setContextMenu({ x: e.clientX, y: e.clientY, node });
                    }}
                    onDragOver={(e) => {
                      if (node.kind === 'folder') {
                        e.preventDefault();
                        e.stopPropagation();
                        setDragOverKey(node.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverKey === node.id) setDragOverKey(null);
                    }}
                    onDrop={(e) => {
                      if (node.kind === 'folder') {
                        void handleDrop(e, node.key);
                      }
                    }}
                    className={`group cursor-pointer select-none transition-colors ${
                      isDragTarget
                        ? 'bg-accent/15 outline outline-1 outline-accent'
                        : isSelected
                          ? 'bg-bg-active'
                          : 'hover:bg-bg-hover/65'
                    }`}
                  >
                    <td
                      className="py-2 pl-4 pr-2"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleRowSelect(node.id);
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        aria-label={`Select ${node.name}`}
                        className="accent-accent align-middle"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {node.kind === 'folder' ? (
                          <Folder className="w-4 h-4 text-text-secondary shrink-0" strokeWidth={1.6} />
                        ) : (
                          getFileIcon(node.name)
                        )}
                        <span
                          className={`truncate ${
                            node.kind === 'folder'
                              ? 'font-medium text-text-primary'
                              : 'text-text-primary'
                          }`}
                        >
                          {node.name}
                          {node.kind === 'folder' && <span className="text-text-muted/60">/</span>}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right text-text-muted tabular-nums text-[12px]">
                      {node.kind === 'folder' ? '—' : formatBytes(node.size)}
                    </td>
                    <td className="py-2 px-3 text-right text-text-muted tabular-nums text-[12px]">
                      {node.kind === 'folder' ? '—' : formatRelativeTime(node.lastModified)}
                    </td>
                    <td
                      className="py-1.5 pl-2 pr-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        {node.kind === 'file' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void downloadFile(node.bucket, node.key)}
                              title="Download"
                              className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedNode(node);
                                setShowInspector(true);
                                void refreshInspectorMeta(node.bucket, node.key);
                              }}
                              title="Inspect metadata"
                              className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setDialog({ kind: 'rename', node })}
                          title="Rename / Move"
                          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDialog({ kind: 'delete', nodes: [node] })}
                          title="Delete"
                          className="p-1 rounded text-text-muted hover:text-danger hover:bg-danger/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {allRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-16 text-center text-[12px] text-text-muted">
                    {needle
                      ? 'No matching items in this folder. Press Enter to search the entire bucket.'
                      : 'This folder is empty. Drop files here or click Upload to add objects.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}

        {!deepMode && hasMore && (
          <div className="py-3 text-center border-t border-border-subtle">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadListing(continuationToken)}
              className="px-3.5 py-1.5 rounded border border-border-strong bg-bg-input text-[12px] text-text-secondary hover:text-text-primary hover:bg-bg-hover disabled:opacity-50"
            >
              {loadingMore ? 'Loading…' : 'Load more objects'}
            </button>
          </div>
        )}
      </div>

      {/* Context menu */}
      {contextMenu && (
        <div
          style={{
            top: Math.min(contextMenu.y, window.innerHeight - 250),
            left: Math.min(contextMenu.x, window.innerWidth - 190),
          }}
          className="fixed z-50 w-44 py-1 rounded-md border border-border-strong bg-bg-input shadow-md text-[12px]"
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.node.kind === 'file' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  void openFileTab(contextMenu.node.bucket, contextMenu.node.key, {
                    knownSize: contextMenu.node.size,
                  });
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-bg-hover flex items-center gap-2 text-text-primary"
              >
                <FileText className="w-3.5 h-3.5 text-text-muted" /> Open
              </button>
              <button
                type="button"
                onClick={() => {
                  void downloadFile(contextMenu.node.bucket, contextMenu.node.key);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-bg-hover flex items-center gap-2 text-text-primary"
              >
                <Download className="w-3.5 h-3.5 text-text-muted" /> Download
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedNode(contextMenu.node);
                  setShowInspector(true);
                  void refreshInspectorMeta(contextMenu.node.bucket, contextMenu.node.key);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-bg-hover flex items-center gap-2 text-text-primary"
              >
                <Info className="w-3.5 h-3.5 text-text-muted" /> Metadata
              </button>
              <div className="my-1 border-t border-border-subtle" />
              <button
                type="button"
                onClick={() => {
                  setDialog({ kind: 'rename', node: contextMenu.node });
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-bg-hover flex items-center gap-2 text-text-primary"
              >
                <Pencil className="w-3.5 h-3.5 text-text-muted" /> Rename / Move
              </button>
              <button
                type="button"
                onClick={() => {
                  setDialog({ kind: 'copy', node: contextMenu.node });
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-bg-hover flex items-center gap-2 text-text-primary"
              >
                <Copy className="w-3.5 h-3.5 text-text-muted" /> Copy to…
              </button>
              <div className="my-1 border-t border-border-subtle" />
              <button
                type="button"
                onClick={() => {
                  setDialog({ kind: 'delete', nodes: [contextMenu.node] });
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-danger/10 flex items-center gap-2 text-danger"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setActivePrefix(contextMenu.node.key);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-bg-hover flex items-center gap-2 text-text-primary"
              >
                <Folder className="w-3.5 h-3.5 text-text-muted" /> Open folder
              </button>
              <button
                type="button"
                onClick={() => {
                  setDialog({ kind: 'rename', node: contextMenu.node });
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-bg-hover flex items-center gap-2 text-text-primary"
              >
                <Pencil className="w-3.5 h-3.5 text-text-muted" /> Rename / Move
              </button>
              <div className="my-1 border-t border-border-subtle" />
              <button
                type="button"
                onClick={() => {
                  setDialog({ kind: 'delete', nodes: [contextMenu.node] });
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-danger/10 flex items-center gap-2 text-danger"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete folder
              </button>
            </>
          )}
        </div>
      )}

      {/* Action modals */}
      <FileActionModals
        dialog={dialog}
        onClose={() => setDialog(null)}
        defaultSseCKey={activeWorkspace.secrets?.defaultSseCKey}
        keyring={activeWorkspace.secrets?.sseCKeyring}
        onCreateFile={handleCreateFile}
        onCreateFolder={handleCreateFolder}
        onRenameMove={handleRenameMove}
        onCopy={handleCopy}
        onDelete={handleDelete}
        onUploadWithOptions={(bucket, prefix, items, sseCKey) =>
          uploadFiles(bucket, prefix, items, { sseCKey })
        }
      />
    </div>
  );
}
