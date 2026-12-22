import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  KeyRound,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBytes } from '../../lib/fileTypes';

export function TransferQueue() {
  const {
    showTransfers,
    setShowTransfers,
    transfers,
    cancelTransfer,
    clearCompletedTransfers,
  } = useApp();

  if (!showTransfers) return null;

  return (
    <div className="h-48 shrink-0 border-t border-border-subtle bg-bg-surface flex flex-col">
      <div className="h-[34px] px-3 flex items-center justify-between border-b border-border-subtle shrink-0">
        <div className="flex items-center gap-2 text-[12px] font-semibold text-text-primary">
          Transfers
          <span className="text-[11px] font-normal text-text-muted tabular-nums">{transfers.length}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {transfers.some((t) => t.status !== 'active' && t.status !== 'queued') && (
            <button
              type="button"
              onClick={clearCompletedTransfers}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-text-muted hover:text-text-primary hover:bg-bg-hover"
            >
              <Trash2 className="w-3 h-3" />
              Clear finished
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowTransfers(false)}
            className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover"
            aria-label="Close transfers panel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
        {transfers.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-text-muted">
            No uploads or downloads yet.
          </div>
        ) : (
          transfers.map((t) => {
            const pct =
              t.totalBytes > 0 ? Math.min(100, Math.round((t.loadedBytes / t.totalBytes) * 100)) : 0;
            return (
              <div key={t.id} className="px-3 py-2 flex items-center gap-3 text-xs">
                <span
                  className="w-6 h-6 rounded border border-border-subtle bg-bg-input flex items-center justify-center shrink-0 text-text-secondary"
                >
                  {t.direction === 'upload' ? (
                    <ArrowUp className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDown className="w-3.5 h-3.5" />
                  )}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-text-primary truncate">{t.fileName}</span>
                    {t.sseCLabel && (
                      <span className="flex items-center gap-0.5 text-[10px] px-1.5 py-0.2 rounded bg-accent-soft text-accent shrink-0">
                        <KeyRound className="w-2.5 h-2.5" />
                        {t.sseCLabel}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-text-muted truncate">
                    {t.bucket}/{t.key}
                  </div>
                  {t.status === 'active' && (
                    <div className="mt-1 h-1 rounded-full bg-bg-elevated overflow-hidden">
                      <div
                        className="h-full bg-accent transition-all duration-150"
                        style={{ width: `${t.totalBytes > 0 ? pct : 35}%` }}
                      />
                    </div>
                  )}
                  {t.error && (
                    <div className="text-[10px] text-danger mt-0.5 truncate">{t.error}</div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 text-[11px] tabular-nums">
                  {t.status === 'active' && (
                    <>
                      <span className="text-text-muted">
                        {formatBytes(t.loadedBytes)}
                        {t.totalBytes > 0 ? ` / ${formatBytes(t.totalBytes)}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => cancelTransfer(t.id)}
                        className="text-text-muted hover:text-danger px-1.5 py-0.5 rounded hover:bg-bg-hover"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {t.status === 'completed' && (
                    <span className="flex items-center gap-1 text-success">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {formatBytes(t.totalBytes)}
                    </span>
                  )}
                  {(t.status === 'failed' || t.status === 'cancelled') && (
                    <span className="flex items-center gap-1 text-danger">
                      <XCircle className="w-3.5 h-3.5" />
                      {t.status}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
