import { useCallback, useEffect, useState } from 'react';
import { Database, Loader2, Lock, RefreshCw, Search, ShieldAlert, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isLikelyCorsOrNetworkError } from '../../lib/corsSnippets';
import { formatS3Error, listBuckets } from '../../lib/s3Client';
import type { TreeNode } from '../../types/s3';

export function BucketSidebar() {
  const {
    activeWorkspace,
    s3Client,
    activeBucket,
    selectBucket,
    openWorkspaceModal,
    setShowLockModal,
    openCorsHelp,
  } = useApp();

  const [buckets, setBuckets] = useState<TreeNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; cors?: boolean } | null>(null);
  const [filter, setFilter] = useState('');

  const loadBuckets = useCallback(async () => {
    if (!activeWorkspace || !s3Client) {
      setBuckets([]);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const pinned = activeWorkspace.config.defaultBucket?.trim();
      if (pinned) {
        const prefix = activeWorkspace.config.defaultPrefix?.trim() || '';
        const cleanPrefix = prefix ? (prefix.endsWith('/') ? prefix : `${prefix}/`) : '';
        const pinnedNode: TreeNode = {
          id: `b:${pinned}`,
          kind: 'bucket',
          name: pinned,
          bucket: pinned,
          key: cleanPrefix,
        };
        setBuckets([pinnedNode]);
        if (activeBucket !== pinned) {
          selectBucket(pinned, cleanPrefix);
        }
      } else {
        const list = await listBuckets(s3Client);
        setBuckets(list);
        if (list.length > 0 && !list.some((b) => b.bucket === activeBucket)) {
          selectBucket(list[0].bucket);
        }
      }
    } catch (err) {
      const msg = formatS3Error(err);
      setError({ message: msg, cors: isLikelyCorsOrNetworkError(err) });
      setBuckets([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace?.config.id, activeWorkspace?.config.defaultBucket, activeWorkspace?.config.defaultPrefix, s3Client]);

  useEffect(() => {
    setFilter('');
    void loadBuckets();
  }, [loadBuckets]);

  if (!activeWorkspace) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-5 text-center gap-3">
        <Database className="w-6 h-6 text-text-muted/60" strokeWidth={1.5} />
        <div>
          <div className="text-[12.5px] font-medium text-text-primary">No workspaces</div>
          <div className="text-[11.5px] text-text-muted mt-0.5">
            Connect an S3 endpoint to list buckets.
          </div>
        </div>
        <button
          type="button"
          onClick={() => openWorkspaceModal()}
          className="px-3 py-1.5 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors"
        >
          Add workspace
        </button>
      </div>
    );
  }

  if (activeWorkspace.isLocked) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-5 text-center gap-3">
        <Lock className="w-6 h-6 text-warning" strokeWidth={1.5} />
        <div>
          <div className="text-[12.5px] font-medium text-text-primary">Vault locked</div>
          <div className="text-[11.5px] text-text-muted mt-0.5">
            Unlock to access &ldquo;{activeWorkspace.config.name}&rdquo;.
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowLockModal(true)}
          className="px-3 py-1.5 rounded bg-warning text-white text-xs font-medium hover:opacity-90 transition-opacity"
        >
          Unlock vault
        </button>
      </div>
    );
  }

  if (activeWorkspace.needsSessionSecrets) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-5 text-center gap-3">
        <ShieldAlert className="w-6 h-6 text-accent" strokeWidth={1.5} />
        <div>
          <div className="text-[12.5px] font-medium text-text-primary">Credentials needed</div>
          <div className="text-[11.5px] text-text-muted mt-0.5">
            Enter session credentials for &ldquo;{activeWorkspace.config.name}&rdquo;.
          </div>
        </div>
        <button
          type="button"
          onClick={() => openWorkspaceModal(activeWorkspace.config.id, true)}
          className="px-3 py-1.5 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors"
        >
          Enter credentials
        </button>
      </div>
    );
  }

  const needle = filter.trim().toLowerCase();
  const visible = needle ? buckets.filter((b) => b.name.toLowerCase().includes(needle)) : buckets;

  return (
    <div className="flex-1 flex flex-col min-h-0 select-none">
      {/* Header */}
      <div className="h-[34px] px-3 flex items-center justify-between gap-2 border-b border-border-subtle shrink-0">
        <span className="text-[12px] font-semibold text-text-primary truncate">
          {activeWorkspace.config.name}
        </span>
        <button
          type="button"
          onClick={() => void loadBuckets()}
          title="Refresh buckets"
          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
        </button>
      </div>

      {/* Section label & filter */}
      <div className="px-2.5 pt-2.5 pb-2 border-b border-border-subtle space-y-2 shrink-0">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-medium text-text-muted">Buckets</span>
          {buckets.length > 0 && (
            <span className="text-[10.5px] text-text-muted tabular-nums">{buckets.length}</span>
          )}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-2 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter buckets…"
            className="w-full pl-7 pr-6 py-1 rounded border border-border-strong bg-bg-input text-[12px] text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
          />
          {filter && (
            <button
              type="button"
              onClick={() => setFilter('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Buckets-only list */}
      <div className="flex-1 overflow-y-auto py-1 min-h-0">
        {loading && (
          <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-text-muted">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
            Loading buckets…
          </div>
        )}

        {error && (
          <div className="m-2.5 p-2.5 rounded border border-danger/30 bg-danger/10 text-[11.5px] text-danger space-y-2">
            <div className="break-words">{error.message}</div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void loadBuckets()}
                className="underline font-medium"
              >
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
              <button
                type="button"
                onClick={() => openWorkspaceModal(activeWorkspace.config.id)}
                className="underline font-medium"
              >
                Settings
              </button>
            </div>
          </div>
        )}

        {!loading && !error && visible.length === 0 && (
          <div className="px-3 py-6 text-center text-[11.5px] text-text-muted">
            {filter ? 'No matching buckets.' : 'No accessible buckets found.'}
          </div>
        )}

        {!loading &&
          !error &&
          visible.map((b) => {
            const active = b.bucket === activeBucket;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  selectBucket(
                    b.bucket,
                    activeWorkspace.config.defaultBucket === b.bucket ? b.key : '',
                  )
                }
                title={b.bucket}
                className={`w-full px-3 py-1.5 flex items-center gap-2 text-left text-[12px] transition-colors relative ${
                  active
                    ? 'bg-bg-active text-text-primary font-medium'
                    : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-accent" />
                )}
                <Database className="w-3.5 h-3.5 shrink-0 text-text-muted" strokeWidth={1.65} />
                <span className="truncate">{b.name}</span>
              </button>
            );
          })}
      </div>
    </div>
  );
}
