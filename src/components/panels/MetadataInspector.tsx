import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBytes } from '../../lib/fileTypes';
import { formatS3Error, generatePresignedGetUrl } from '../../lib/s3Client';

export function MetadataInspector() {
  const {
    showInspector,
    setShowInspector,
    inspectorMeta,
    inspectorLoading,
    inspectorError,
    refreshInspectorMeta,
    activeTab,
    selectedNode,
    s3Client,
    activeWorkspace,
    pushToast,
  } = useApp();

  const [expiresIn, setExpiresIn] = useState(3600);
  const [presignedUrl, setPresignedUrl] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!showInspector) return null;

  const targetBucket = activeTab?.bucket ?? (selectedNode?.kind === 'file' ? selectedNode.bucket : undefined);
  const targetKey = activeTab?.key ?? (selectedNode?.kind === 'file' ? selectedNode.key : undefined);
  const effectiveSseC = activeTab?.sseCKey ?? activeWorkspace?.secrets?.defaultSseCKey;

  useEffect(() => {
    setPresignedUrl(null);
  }, [targetBucket, targetKey]);

  const copyText = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(label);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const handlePresign = async () => {
    if (!s3Client || !targetBucket || !targetKey) return;
    setSigning(true);
    setPresignedUrl(null);
    try {
      const url = await generatePresignedGetUrl(
        s3Client,
        targetBucket,
        targetKey,
        expiresIn,
        effectiveSseC,
      );
      setPresignedUrl(url);
      pushToast({ type: 'success', title: 'Presigned URL generated' });
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed to generate URL', description: formatS3Error(err) });
    } finally {
      setSigning(false);
    }
  };

  return (
    <aside className="w-76 shrink-0 border-l border-border-subtle bg-bg-surface flex flex-col min-h-0">
      <div className="h-[34px] px-3 flex items-center justify-between border-b border-border-subtle shrink-0">
        <span className="text-[12px] font-semibold text-text-primary">
          Inspector
        </span>
        <div className="flex items-center gap-1">
          {targetBucket && targetKey && (
            <button
              type="button"
              onClick={() => void refreshInspectorMeta(targetBucket, targetKey, effectiveSseC ?? null)}
              title="Refresh metadata"
              className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${inspectorLoading ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowInspector(false)}
            className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
        {!targetBucket || !targetKey ? (
          <div className="text-text-muted text-center py-8">
            Select or open a file to inspect its S3 headers, metadata, and presigned URL.
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                Object Path
              </div>
              <div className="p-2 rounded border border-border-subtle bg-bg-input font-mono text-[11px] break-all text-text-primary">
                s3://{targetBucket}/{targetKey}
              </div>
              <button
                type="button"
                onClick={() => void copyText('s3uri', `s3://${targetBucket}/${targetKey}`)}
                className="flex items-center gap-1 text-[11px] text-accent hover:text-accent-hover"
              >
                {copiedKey === 's3uri' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                Copy S3 URI
              </button>
            </div>

            {inspectorLoading && (
              <div className="flex items-center gap-2 text-text-muted">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                Loading headers…
              </div>
            )}

            {inspectorError && (
              <div className="p-2.5 rounded-md bg-danger/10 border border-danger/30 text-[11px] text-danger break-words">
                {inspectorError}
              </div>
            )}

            {inspectorMeta && (
              <>
                <div className="space-y-2 border-t border-border-subtle pt-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    System Metadata
                  </div>
                  <dl className="space-y-1.5">
                    {[
                      ['Content-Type', inspectorMeta.contentType],
                      ['Size', `${formatBytes(inspectorMeta.contentLength)} (${inspectorMeta.contentLength.toLocaleString()} B)`],
                      ['ETag', inspectorMeta.etag || '—'],
                      [
                        'Last Modified',
                        inspectorMeta.lastModified
                          ? new Date(inspectorMeta.lastModified).toLocaleString()
                          : '—',
                      ],
                      ['Storage Class', inspectorMeta.storageClass || 'STANDARD'],
                      ['Version ID', inspectorMeta.versionId || '—'],
                      ['Cache-Control', inspectorMeta.cacheControl || '—'],
                      ['Encryption', inspectorMeta.sseCustomerAlgorithm || inspectorMeta.serverSideEncryption || 'None'],
                      ['SSE-C Key MD5', inspectorMeta.sseCustomerKeyMD5 || '—'],
                    ].map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[96px_1fr] gap-2">
                        <dt className="text-text-muted truncate">{k}</dt>
                        <dd className="text-text-primary font-mono text-[11px] break-all">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                {Object.keys(inspectorMeta.metadata).length > 0 && (
                  <div className="space-y-2 border-t border-border-subtle pt-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                      User Metadata (x-amz-meta-*)
                    </div>
                    <dl className="space-y-1.5">
                      {Object.entries(inspectorMeta.metadata).map(([k, v]) => (
                        <div key={k} className="p-2 rounded bg-bg-elevated/60 border border-border-subtle">
                          <div className="text-[10px] font-mono text-accent">{k}</div>
                          <div className="text-[11px] font-mono text-text-primary break-all mt-0.5">{v}</div>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </>
            )}

            {/* Presigned URL generator */}
            <div className="space-y-2.5 border-t border-border-subtle pt-3">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                <Link2 className="w-3 h-3" />
                Presigned GET URL
              </div>

              {effectiveSseC && (
                <div className="flex items-start gap-2 p-2 rounded-md bg-warning/10 border border-warning/30 text-[11px] text-warning">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    SSE-C object: callers must send the matching{' '}
                    <code>x-amz-server-side-encryption-customer-*</code> headers (plain browser links cannot send them).
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <select
                  value={expiresIn}
                  onChange={(e) => setExpiresIn(Number(e.target.value))}
                  className="flex-1 px-2 py-1.5 rounded-md border border-border-strong bg-bg-base text-xs text-text-primary focus:outline-none focus:border-accent"
                >
                  <option value={300}>5 minutes</option>
                  <option value={900}>15 minutes</option>
                  <option value={3600}>1 hour</option>
                  <option value={21600}>6 hours</option>
                  <option value={86400}>24 hours</option>
                  <option value={604800}>7 days</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handlePresign()}
                  disabled={signing}
                  className="flex items-center gap-1 px-3 py-1.5 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover disabled:opacity-50"
                >
                  {signing && <Loader2 className="w-3 h-3 animate-spin" />}
                  Sign
                </button>
              </div>

              {presignedUrl && (
                <div className="space-y-1.5">
                  <textarea
                    readOnly
                    value={presignedUrl}
                    rows={4}
                    className="w-full p-2 rounded-md border border-border-strong bg-bg-base font-mono text-[10px] text-text-primary resize-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText('presign', presignedUrl)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded border border-border-strong text-[11px] text-text-primary hover:bg-bg-hover"
                    >
                      {copiedKey === 'presign' ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === 'presign' ? 'Copied' : 'Copy URL'}
                    </button>
                    {effectiveSseC && (
                      <span className="flex items-center gap-1 text-[10px] text-accent">
                        <KeyRound className="w-3 h-3" />
                        Signed with SSE-C
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
