import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Columns2,
  Download,
  Eye,
  FileCode,
  FileQuestion,
  Info,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBytes } from '../../lib/fileTypes';
import { BucketBrowser } from '../explorer/BucketBrowser';
import { ConflictModal } from './ConflictModal';
import { EditorTabs } from './EditorTabs';
import { MarkdownPreview } from './MarkdownPreview';
import { MediaPreview } from './MediaPreview';
import { MonacoFileEditor } from './MonacoFileEditor';

export function EditorPane() {
  const {
    activeWorkspace,
    activeTab,
    updateTabContent,
    setTabMarkdownMode,
    saveTab,
    reloadTab,
    openFileTab,
    downloadFile,
    resolveTabConflictKeepMine,
    resolveTabConflictLoadRemote,
    promptForSseC,
    addKeyToWorkspaceKeyring,
    setShowInspector,
    showInspector,
    openWorkspaceModal,
  } = useApp();

  const [showConflict, setShowConflict] = useState(true);

  useEffect(() => {
    if (activeTab?.conflict) {
      setShowConflict(true);
    }
  }, [activeTab?.conflict]);

  if (!activeTab) {
    if (!activeWorkspace) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-bg-base select-none">
          <div className="flex flex-col items-center gap-7 max-w-sm w-full">
            <div className="flex flex-col items-center gap-2.5 text-text-muted/50">
              <svg viewBox="0 0 24 24" className="w-10 h-10" fill="none">
                <path
                  d="M5.5 19V5L18.5 19V5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                />
              </svg>
              <span className="text-[12px] text-text-muted tracking-tight">
                No workspace connected
              </span>
            </div>

            <button
              type="button"
              onClick={() => openWorkspaceModal()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-accent text-accent-fg text-[12px] font-medium hover:bg-accent-hover transition-colors"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              Add workspace
            </button>

            <div className="w-full pt-5 border-t border-border-subtle space-y-2.5 text-[11.5px]">
              {[
                { label: 'Save file', keys: ['Ctrl', 'S'] },
                { label: 'Upload files or folders', keys: ['Drop'] },
                { label: 'Object actions', keys: ['Right-click'] },
                { label: 'Search entire bucket', keys: ['Enter'] },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between text-text-muted">
                  <span>{item.label}</span>
                  <span className="flex items-center gap-1">
                    {item.keys.map((k) => (
                      <kbd key={k} className="nk-kbd">
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-bg-base">
        <EditorTabs />
        <BucketBrowser />
      </div>
    );
  }

  const handleOpenWithSseC = async () => {
    if (!activeWorkspace) return;
    const answer = await promptForSseC({
      title: 'Provide SSE-C Key',
      description: `Enter the key to decrypt "${activeTab.name}" or try opening without SSE-C.`,
      bucket: activeTab.bucket,
      key: activeTab.key,
      initialError: activeTab.error,
      allowSkip: true,
    });
    if (!answer) return;
    if (answer.key && answer.saveToKeyring) {
      await addKeyToWorkspaceKeyring(activeWorkspace.config.id, answer.key);
    }
    await openFileTab(activeTab.bucket, activeTab.key, {
      forceLarge: true,
      overrideSseC: answer.skip ? null : answer.key,
      skipDefaultSseC: answer.skip,
    });
  };

  const isEditable = activeTab.category === 'code' || activeTab.category === 'markdown';

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-bg-base">
      <EditorTabs />

      {/* File toolbar */}
      <div className="h-[34px] px-3 flex items-center justify-between gap-2 border-b border-border-subtle bg-bg-base shrink-0 text-xs">
        <div className="flex items-center gap-2 min-w-0 font-mono text-[11px] text-text-muted">
          <span className="truncate" title={`${activeTab.bucket}/${activeTab.key}`}>
            <span className="text-text-secondary font-medium">{activeTab.bucket}</span>
            <span className="mx-1 text-text-muted/60">/</span>
            {activeTab.key}
          </span>
          {activeTab.sseCKey && (
            <button
              type="button"
              onClick={() => void handleOpenWithSseC()}
              title="Change SSE-C key for this file"
              className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-border-subtle bg-bg-surface text-text-secondary text-[10px] font-sans font-medium hover:border-border-strong shrink-0"
            >
              <KeyRound className="w-2.5 h-2.5" />
              SSE-C
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab.category === 'markdown' && !activeTab.loading && !activeTab.error && (
            <div className="flex items-center rounded-md border border-border-subtle bg-bg-elevated/60 p-0.5 mr-1">
              {(
                [
                  { id: 'raw', icon: FileCode, label: 'Edit' },
                  { id: 'split', icon: Columns2, label: 'Split' },
                  { id: 'preview', icon: Eye, label: 'Preview' },
                ] as const
              ).map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTabMarkdownMode(activeTab.id, id)}
                  title={label}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition-colors ${
                    (activeTab.markdownMode ?? 'split') === id
                      ? 'bg-bg-surface text-accent shadow-sm'
                      : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span className="hidden md:inline">{label}</span>
                </button>
              ))}
            </div>
          )}

          {isEditable && !activeTab.loading && !activeTab.error && !activeTab.largeFileWarning && (
            <button
              type="button"
              onClick={() => void saveTab(activeTab.id)}
              disabled={activeTab.saving || !activeTab.dirty}
              title="Save changes (Ctrl+S)"
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                activeTab.dirty
                  ? 'bg-accent text-accent-fg hover:bg-accent-hover'
                  : 'text-text-muted bg-bg-surface opacity-60 cursor-default'
              }`}
            >
              {activeTab.saving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Save className="w-3 h-3" />
              )}
              Save
            </button>
          )}

          <button
            type="button"
            onClick={() => void reloadTab(activeTab.id)}
            title="Reload from S3"
            className="p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              void downloadFile(activeTab.bucket, activeTab.key, {
                overrideSseC: activeTab.sseCKey ?? null,
              })
            }
            title="Download file"
            className="p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowInspector(!showInspector)}
            title="Toggle metadata inspector"
            className={`p-1.5 rounded transition-colors ${
              showInspector
                ? 'text-accent bg-accent-soft'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-hover'
            }`}
          >
            <Info className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-h-0 relative">
        {activeTab.loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs text-text-muted">
            <Loader2 className="w-5 h-5 animate-spin text-accent" />
            <span>Loading {activeTab.name} from S3…</span>
          </div>
        ) : activeTab.largeFileWarning ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <AlertTriangle className="w-9 h-9 text-warning" />
            <div>
              <div className="text-sm font-semibold text-text-primary">Large File Warning</div>
              <p className="text-xs text-text-muted max-w-md mt-1">
                This file is <strong>{formatBytes(activeTab.largeFileWarning.size)}</strong>, above your preview limit of{' '}
                <strong>{activeTab.largeFileWarning.limitMB} MB</strong>. Loading it into browser memory may slow down the tab.
              </p>
            </div>
            <div className="flex items-center gap-2 mt-1">
              <button
                type="button"
                onClick={() =>
                  void openFileTab(activeTab.bucket, activeTab.key, {
                    knownSize: activeTab.size,
                    forceLarge: true,
                  })
                }
                className="px-3 py-1.5 rounded bg-warning text-white text-xs font-medium hover:opacity-90"
              >
                Open Anyway
              </button>
              <button
                type="button"
                onClick={() => void downloadFile(activeTab.bucket, activeTab.key)}
                className="px-3.5 py-1.5 rounded-lg border border-border-strong text-xs text-text-primary hover:bg-bg-hover"
              >
                Download Instead
              </button>
            </div>
          </div>
        ) : activeTab.needsSseC ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <ShieldAlert className="w-9 h-9 text-warning" />
            <div>
              <div className="text-sm font-semibold text-text-primary">
                Encryption Key Required (SSE-C)
              </div>
              <p className="text-xs text-text-muted max-w-md mt-1 break-words">
                {activeTab.error || 'The object may be encrypted with a different SSE-C key, or unencrypted when a default key was sent.'}
              </p>
            </div>
            <div className="flex items-center gap-2 mt-1">
              <button
                type="button"
                onClick={() => void handleOpenWithSseC()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Enter SSE-C Key
              </button>
              <button
                type="button"
                onClick={() =>
                  void openFileTab(activeTab.bucket, activeTab.key, {
                    forceLarge: true,
                    skipDefaultSseC: true,
                  })
                }
                className="px-3.5 py-1.5 rounded-lg border border-border-strong text-xs text-text-primary hover:bg-bg-hover"
              >
                Retry Without SSE-C
              </button>
            </div>
          </div>
        ) : activeTab.error ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <AlertTriangle className="w-9 h-9 text-danger" />
            <div className="text-sm font-semibold text-text-primary">Failed to open file</div>
            <p className="text-xs text-danger max-w-lg break-words">{activeTab.error}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void reloadTab(activeTab.id)}
                className="px-3.5 py-1.5 rounded-lg border border-border-strong text-xs text-text-primary hover:bg-bg-hover"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => void handleOpenWithSseC()}
                className="px-3.5 py-1.5 rounded-lg border border-border-strong text-xs text-text-primary hover:bg-bg-hover"
              >
                Try with SSE-C Key
              </button>
            </div>
          </div>
        ) : activeTab.category === 'binary' ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <FileQuestion className="w-10 h-10 text-text-muted/70" />
            <div>
              <div className="text-sm font-semibold text-text-primary">{activeTab.name}</div>
              <p className="text-xs text-text-muted mt-1">
                Binary file ({activeTab.meta?.contentType || 'unknown type'} · {formatBytes(activeTab.size)}) — cannot be previewed as text.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void downloadFile(activeTab.bucket, activeTab.key, {
                  overrideSseC: activeTab.sseCKey ?? null,
                })
              }
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover"
            >
              <Download className="w-3.5 h-3.5" />
              Download File
            </button>
          </div>
        ) : activeTab.category === 'image' ||
          activeTab.category === 'pdf' ||
          activeTab.category === 'audio' ||
          activeTab.category === 'video' ? (
          <MediaPreview
            tab={activeTab}
            onDownload={() =>
              void downloadFile(activeTab.bucket, activeTab.key, {
                overrideSseC: activeTab.sseCKey ?? null,
              })
            }
          />
        ) : activeTab.category === 'markdown' ? (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {(activeTab.markdownMode ?? 'split') !== 'preview' && (
              <div
                className={`${
                  (activeTab.markdownMode ?? 'split') === 'split'
                    ? 'w-1/2 border-r border-border-subtle'
                    : 'w-full'
                } min-h-0 min-w-0`}
              >
                <MonacoFileEditor
                  pathKey={activeTab.id}
                  value={activeTab.currentContent ?? ''}
                  language="markdown"
                  onChange={(v) => updateTabContent(activeTab.id, v)}
                  onSave={() => void saveTab(activeTab.id)}
                />
              </div>
            )}
            {(activeTab.markdownMode ?? 'split') !== 'raw' && (
              <div
                className={`${
                  (activeTab.markdownMode ?? 'split') === 'split' ? 'w-1/2' : 'w-full'
                } min-h-0 min-w-0 overflow-hidden`}
              >
                <MarkdownPreview content={activeTab.currentContent ?? ''} />
              </div>
            )}
          </div>
        ) : (
          <MonacoFileEditor
            pathKey={activeTab.id}
            value={activeTab.currentContent ?? ''}
            language={activeTab.language}
            onChange={(v) => updateTabContent(activeTab.id, v)}
            onSave={() => void saveTab(activeTab.id)}
          />
        )}
      </div>

      {/* ETag Conflict modal */}
      {activeTab.conflict && showConflict && (
        <ConflictModal
          tab={activeTab}
          onKeepMine={() => void resolveTabConflictKeepMine(activeTab.id)}
          onLoadRemote={() => resolveTabConflictLoadRemote(activeTab.id)}
          onClose={() => setShowConflict(false)}
        />
      )}
    </div>
  );
}
