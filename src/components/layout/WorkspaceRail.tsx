import {
  ArrowDownUp,
  Download,
  HelpCircle,
  Lock,
  Monitor,
  Moon,
  Plus,
  Settings2,
  ShieldAlert,
  Sun,
  Unlock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';

export function WorkspaceRail() {
  const {
    workspaces,
    activeWorkspaceId,
    selectWorkspace,
    openWorkspaceModal,
    store,
    vaultLocked,
    setShowLockModal,
    setShowImportExportModal,
    showTransfers,
    setShowTransfers,
    transfers,
    openCorsHelp,
  } = useApp();
  const { mode, cycleMode } = useTheme();

  const activeTransfers = transfers.filter((t) => t.status === 'active').length;

  const themeIcon =
    mode === 'dark' ? (
      <Moon className="w-[15px] h-[15px]" strokeWidth={1.75} />
    ) : mode === 'light' ? (
      <Sun className="w-[15px] h-[15px]" strokeWidth={1.75} />
    ) : (
      <Monitor className="w-[15px] h-[15px]" strokeWidth={1.75} />
    );

  return (
    <aside className="w-11 shrink-0 flex flex-col items-center py-2.5 gap-1.5 border-r border-border-subtle bg-bg-surface select-none">
      {/* Monochrome minimal brand mark */}
      <div
        className="w-7 h-7 rounded flex items-center justify-center text-text-primary mb-1"
        title="Naikee"
      >
        <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none">
          <path
            d="M5.5 19V5L18.5 19V5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
        </svg>
      </div>

      <div className="w-5 h-px bg-border-subtle" />

      {/* Workspace buttons */}
      <div className="flex-1 w-full flex flex-col items-center gap-1.5 overflow-y-auto py-1">
        {workspaces.map((ws) => {
          const active = ws.config.id === activeWorkspaceId;
          const initials = ws.config.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() || '')
            .join('') || 'S3';

          return (
            <div key={ws.config.id} className="relative flex items-center justify-center w-full">
              {active && (
                <span className="absolute left-0 w-[2px] h-4 rounded-r bg-accent" />
              )}
              <button
                type="button"
                onClick={() => selectWorkspace(ws.config.id)}
                title={`${ws.config.name} — ${ws.config.endpoint}`}
                className={`relative w-7 h-7 rounded text-[10.5px] font-semibold tracking-tight flex items-center justify-center transition-colors border ${
                  active
                    ? 'bg-bg-base text-text-primary border-border-strong'
                    : 'bg-transparent text-text-muted border-transparent hover:bg-bg-hover hover:text-text-primary'
                }`}
              >
                {initials}
                <span
                  className="w-1.5 h-1.5 rounded-full absolute -top-0.5 -right-0.5 ring-1 ring-bg-surface"
                  style={{ backgroundColor: ws.config.color }}
                />
                {(ws.isLocked || ws.needsSessionSecrets) && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-bg-surface border border-border-strong flex items-center justify-center">
                    {ws.isLocked ? (
                      <Lock className="w-1.5 h-1.5 text-warning" />
                    ) : (
                      <ShieldAlert className="w-1.5 h-1.5 text-accent" />
                    )}
                  </span>
                )}
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => openWorkspaceModal()}
          title="New workspace"
          className="w-7 h-7 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover flex items-center justify-center transition-colors"
        >
          <Plus className="w-[15px] h-[15px]" strokeWidth={1.75} />
        </button>
      </div>

      <div className="w-5 h-px bg-border-subtle" />

      {/* Utility actions */}
      <div className="flex flex-col items-center gap-0.5">
        {activeWorkspaceId && (
          <button
            type="button"
            onClick={() => openWorkspaceModal(activeWorkspaceId)}
            title="Workspace settings"
            className="w-7 h-7 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover flex items-center justify-center transition-colors"
          >
            <Settings2 className="w-[15px] h-[15px]" strokeWidth={1.75} />
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowTransfers(!showTransfers)}
          title="Transfers"
          className={`relative w-7 h-7 rounded flex items-center justify-center transition-colors ${
            showTransfers
              ? 'text-text-primary bg-bg-hover'
              : 'text-text-muted hover:text-text-primary hover:bg-bg-hover'
          }`}
        >
          <ArrowDownUp className="w-[15px] h-[15px]" strokeWidth={1.75} />
          {activeTransfers > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-3.5 h-3.5 px-0.5 rounded-full bg-accent text-accent-fg text-[9px] font-semibold flex items-center justify-center tabular-nums">
              {activeTransfers}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setShowImportExportModal(true)}
          title="Import / export workspaces"
          className="w-7 h-7 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover flex items-center justify-center transition-colors"
        >
          <Download className="w-[15px] h-[15px]" strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={() => setShowLockModal(true)}
          title={
            store.vault.enabled
              ? vaultLocked
                ? 'Vault locked'
                : 'Vault unlocked'
              : 'Encrypt stored secrets'
          }
          className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
            store.vault.enabled
              ? vaultLocked
                ? 'text-warning hover:bg-bg-hover'
                : 'text-success hover:bg-bg-hover'
              : 'text-text-muted hover:text-text-primary hover:bg-bg-hover'
          }`}
        >
          {store.vault.enabled && !vaultLocked ? (
            <Unlock className="w-[15px] h-[15px]" strokeWidth={1.75} />
          ) : (
            <Lock className="w-[15px] h-[15px]" strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          onClick={() => openCorsHelp()}
          title="CORS guide"
          className="w-7 h-7 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover flex items-center justify-center transition-colors"
        >
          <HelpCircle className="w-[15px] h-[15px]" strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={cycleMode}
          title={`Theme: ${mode}`}
          className="w-7 h-7 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover flex items-center justify-center transition-colors"
        >
          {themeIcon}
        </button>
      </div>
    </aside>
  );
}
