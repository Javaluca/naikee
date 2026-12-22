import { ArrowDownUp, Info, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBytes } from '../../lib/fileTypes';
import { isInsecureEndpointForSseC } from '../../lib/ssec';

export function StatusBar() {
  const {
    activeWorkspace,
    activeTab,
    transfers,
    showTransfers,
    setShowTransfers,
    showInspector,
    setShowInspector,
    openCorsHelp,
    store,
    vaultLocked,
  } = useApp();

  const activeTransfers = transfers.filter((t) => t.status === 'active').length;
  const insecureHttp =
    activeWorkspace?.config.endpoint &&
    activeWorkspace.config.hasDefaultSseC &&
    isInsecureEndpointForSseC(activeWorkspace.config.endpoint);

  return (
    <footer className="h-[26px] shrink-0 px-2.5 flex items-center justify-between gap-4 border-t border-border-subtle bg-bg-surface text-[11px] text-text-muted select-none">
      <div className="flex items-center gap-3 min-w-0">
        {activeWorkspace ? (
          <>
            <span className="text-text-primary font-medium truncate">
              {activeWorkspace.config.name}
            </span>
            <span className="hidden sm:inline font-mono text-[10.5px] text-text-muted truncate max-w-[260px]" title={activeWorkspace.config.endpoint}>
              {activeWorkspace.config.endpoint.replace(/^https?:\/\//, '')}
            </span>
            <span className="hidden md:inline text-text-muted">
              {activeWorkspace.config.region}
              {activeWorkspace.config.forcePathStyle ? ' · path' : ' · vhost'}
            </span>
            {activeWorkspace.secrets?.defaultSseCKey && (
              <span
                className={`flex items-center gap-1 ${
                  insecureHttp ? 'text-warning' : 'text-text-secondary'
                }`}
                title={
                  insecureHttp
                    ? 'Warning: SSE-C over plain HTTP is typically rejected by S3 servers'
                    : `Default SSE-C: ${activeWorkspace.secrets.defaultSseCKey.label}`
                }
              >
                <KeyRound className="w-3 h-3" strokeWidth={1.75} />
                <span>SSE-C</span>
              </span>
            )}
          </>
        ) : (
          <span>Ready</span>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0 tabular-nums">
        {activeTab && (
          <span className="hidden sm:flex items-center gap-2 text-text-secondary">
            {activeTab.dirty && <span className="text-warning">Modified</span>}
            {activeTab.size !== undefined && <span>{formatBytes(activeTab.size)}</span>}
            {activeTab.category === 'code' || activeTab.category === 'markdown' ? (
              <span className="font-mono text-[10.5px] text-text-muted">{activeTab.language}</span>
            ) : null}
          </span>
        )}

        <button
          type="button"
          onClick={() => openCorsHelp()}
          className="hover:text-text-primary transition-colors hidden md:inline"
        >
          CORS
        </button>

        {store.vault.enabled && (
          <span className={`flex items-center gap-1 ${vaultLocked ? 'text-warning' : 'text-success'}`}>
            {vaultLocked ? <Lock className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
            {vaultLocked ? 'Locked' : 'Vault'}
          </span>
        )}

        <button
          type="button"
          onClick={() => setShowTransfers(!showTransfers)}
          className={`flex items-center gap-1 hover:text-text-primary transition-colors ${
            showTransfers ? 'text-text-primary font-medium' : ''
          }`}
        >
          <ArrowDownUp className="w-3 h-3" strokeWidth={1.75} />
          <span>Transfers{activeTransfers > 0 ? ` ${activeTransfers}` : ''}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowInspector(!showInspector)}
          className={`flex items-center gap-1 hover:text-text-primary transition-colors ${
            showInspector ? 'text-text-primary font-medium' : ''
          }`}
        >
          <Info className="w-3 h-3" strokeWidth={1.75} />
          <span>Inspector</span>
        </button>
      </div>
    </footer>
  );
}
