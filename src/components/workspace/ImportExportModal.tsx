import React, { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { buildExportBundle, parseImportBundle } from '../../lib/storage';
import { Modal } from '../ui/Modal';

export function ImportExportModal() {
  const {
    showImportExportModal,
    setShowImportExportModal,
    store,
    workspaces,
    importWorkspaces,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState<'export' | 'import'>('export');
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [importPassphrase, setImportPassphrase] = useState('');
  const [pendingJson, setPendingJson] = useState<string | null>(null);
  const [needsPassphrase, setNeedsPassphrase] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleClose = () => {
    setError(null);
    setPendingJson(null);
    setNeedsPassphrase(false);
    setExportPassphrase('');
    setImportPassphrase('');
    setShowImportExportModal(false);
  };

  const handleExport = async () => {
    setError(null);
    if (includeSecrets && exportPassphrase.length < 6) {
      setError('Please enter an export passphrase (at least 6 characters) to encrypt secrets.');
      return;
    }

    const runtimeMap: Record<string, NonNullable<(typeof workspaces)[number]['secrets']>> = {};
    for (const w of workspaces) {
      if (w.secrets) runtimeMap[w.config.id] = w.secrets;
    }

    const bundle = await buildExportBundle(store.workspaces, runtimeMap, {
      includeSecrets,
      passphrase: includeSecrets ? exportPassphrase : undefined,
    });

    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `naikee-workspaces-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    pushToast({ type: 'success', title: 'Workspaces exported' });
    handleClose();
  };

  const processImport = async (raw: string, passphrase?: string) => {
    setError(null);
    try {
      const result = await parseImportBundle(raw, passphrase);
      if (result.needsPassphrase) {
        setPendingJson(raw);
        setNeedsPassphrase(true);
        return;
      }
      if (result.records) {
        await importWorkspaces(result.records);
        handleClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse or decrypt workspace file.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    await processImport(text);
    e.target.value = '';
  };

  return (
    <Modal
      open={showImportExportModal}
      onClose={handleClose}
      size="md"
      title="Import / Export Workspaces"
      subtitle="Move your workspace definitions between browsers safely as JSON."
    >
      <div className="space-y-4">
        <div className="flex border-b border-border-subtle">
          {(['export', 'import'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                setError(null);
              }}
              className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors capitalize ${
                tab === t
                  ? 'border-accent text-accent'
                  : 'border-transparent text-text-muted hover:text-text-primary'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'export' ? (
          <div className="space-y-4">
            <p className="text-xs text-text-secondary">
              Exporting <strong>{store.workspaces.length}</strong> workspace
              {store.workspaces.length === 1 ? '' : 's'}.
            </p>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-border-subtle bg-bg-elevated/40 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSecrets}
                onChange={(e) => setIncludeSecrets(e.target.checked)}
                className="mt-0.5 accent-accent"
              />
              <div>
                <div className="text-xs font-medium text-text-primary">
                  Include encrypted credentials &amp; SSE-C keys
                </div>
                <div className="text-[11px] text-text-muted mt-0.5">
                  Encrypted with AES-GCM using the export passphrase below.
                </div>
              </div>
            </label>

            {includeSecrets && (
              <label className="block">
                <span className="text-xs font-medium text-text-secondary">Export Passphrase</span>
                <input
                  type="password"
                  value={exportPassphrase}
                  onChange={(e) => setExportPassphrase(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm text-text-primary focus:outline-none focus:border-accent"
                />
              </label>
            )}

            {error && (
              <div className="p-2.5 rounded-lg bg-danger/10 border border-danger/30 text-xs text-danger">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleExport}
              disabled={store.workspaces.length === 0}
              className="w-full flex items-center justify-center gap-2 py-2 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download Export JSON
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {!needsPassphrase ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-border-strong hover:border-accent rounded-xl p-8 text-center cursor-pointer transition-colors bg-bg-elevated/30"
              >
                <Upload className="w-7 h-7 text-accent mx-auto mb-2" />
                <div className="text-sm font-medium text-text-primary">
                  Choose a Naikee export JSON file
                </div>
                <div className="text-xs text-text-muted mt-1">
                  Imported workspaces are added alongside existing ones.
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-text-secondary">
                  This export file contains encrypted secrets. Enter the passphrase used when exporting:
                </p>
                <input
                  type="password"
                  autoFocus
                  value={importPassphrase}
                  onChange={(e) => setImportPassphrase(e.target.value)}
                  placeholder="Export passphrase"
                  className="w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm text-text-primary focus:outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => pendingJson && void processImport(pendingJson, importPassphrase)}
                  className="w-full py-2 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors"
                >
                  Decrypt &amp; Import
                </button>
              </div>
            )}

            {error && (
              <div className="p-2.5 rounded-lg bg-danger/10 border border-danger/30 text-xs text-danger">
                {error}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
