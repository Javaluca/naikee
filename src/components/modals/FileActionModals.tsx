import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Trash2 } from 'lucide-react';
import type { TreeNode } from '../../types/s3';
import type { SseCKeyConfig, SseCKeyFormat } from '../../types/workspace';
import { generateId } from '../../lib/crypto';
import { joinPrefix } from '../../lib/fileTypes';
import { resolveSseC } from '../../lib/ssec';
import { Modal } from '../ui/Modal';

export type FileActionDialog =
  | { kind: 'new-file'; bucket: string; prefix: string }
  | { kind: 'new-folder'; bucket: string; prefix: string }
  | { kind: 'rename'; node: TreeNode }
  | { kind: 'copy'; node: TreeNode }
  | { kind: 'delete'; nodes: TreeNode[] }
  | { kind: 'upload-options'; bucket: string; prefix: string; items: { file: File; relativePath?: string }[] };

interface FileActionModalsProps {
  dialog: FileActionDialog | null;
  onClose: () => void;
  defaultSseCKey?: SseCKeyConfig;
  keyring?: SseCKeyConfig[];
  onCreateFile: (bucket: string, key: string, sseCKey?: SseCKeyConfig | null) => Promise<void>;
  onCreateFolder: (bucket: string, folderKey: string) => Promise<void>;
  onRenameMove: (
    node: TreeNode,
    destBucket: string,
    destKey: string,
    sseC: { source?: SseCKeyConfig | null; dest?: SseCKeyConfig | null },
  ) => Promise<void>;
  onCopy: (
    node: TreeNode,
    destBucket: string,
    destKey: string,
    sseC: { source?: SseCKeyConfig | null; dest?: SseCKeyConfig | null },
  ) => Promise<void>;
  onDelete: (nodes: TreeNode[]) => Promise<void>;
  onUploadWithOptions: (
    bucket: string,
    prefix: string,
    items: { file: File; relativePath?: string }[],
    sseCKey?: SseCKeyConfig | null,
  ) => Promise<void>;
}

export function FileActionModals({
  dialog,
  onClose,
  defaultSseCKey,
  keyring = [],
  onCreateFile,
  onCreateFolder,
  onRenameMove,
  onCopy,
  onDelete,
  onUploadWithOptions,
}: FileActionModalsProps) {
  const [name, setName] = useState('');
  const [destBucket, setDestBucket] = useState('');
  const [destKey, setDestKey] = useState('');
  const [useSseC, setUseSseC] = useState(false);
  const [sseCMode, setSseCMode] = useState<'default' | 'custom' | 'none'>('default');
  const [customFormat, setCustomFormat] = useState<SseCKeyFormat>('base64');
  const [customValue, setCustomValue] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog) return;
    setError(null);
    setBusy(false);
    setShowCustom(false);
    setCustomFormat('base64');
    setCustomValue('');
    setCustomLabel('');
    setSseCMode(defaultSseCKey ? 'default' : 'none');
    setUseSseC(Boolean(defaultSseCKey));

    if (dialog.kind === 'new-file') {
      setName('');
    } else if (dialog.kind === 'new-folder') {
      setName('');
    } else if (dialog.kind === 'rename' || dialog.kind === 'copy') {
      setDestBucket(dialog.node.bucket);
      setDestKey(dialog.node.key);
    }
  }, [dialog, defaultSseCKey]);

  if (!dialog) return null;

  const resolveChosenSseC = async (): Promise<SseCKeyConfig | null> => {
    if (sseCMode === 'none') return null;
    if (sseCMode === 'default') return defaultSseCKey ?? null;
    const keyObj: SseCKeyConfig = {
      id: generateId(),
      label: customLabel.trim() || 'Override Key',
      format: customFormat,
      value: customValue.trim(),
    };
    await resolveSseC(keyObj);
    return keyObj;
  };

  const renderSseCSelector = (labelText = 'SSE-C Encryption') => (
    <div className="p-3 rounded-lg border border-border-subtle bg-bg-elevated/40 space-y-2.5">
      <div className="flex items-center gap-2 text-xs font-medium text-text-secondary">
        <KeyRound className="w-3.5 h-3.5 text-accent" />
        {labelText}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSseCMode('none')}
          className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
            sseCMode === 'none'
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-border-subtle bg-bg-base text-text-muted'
          }`}
        >
          None
        </button>
        {defaultSseCKey && (
          <button
            type="button"
            onClick={() => setSseCMode('default')}
            className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
              sseCMode === 'default'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border-subtle bg-bg-base text-text-muted'
            }`}
          >
            Default ({defaultSseCKey.label})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSseCMode('custom')}
          className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
            sseCMode === 'custom'
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-border-subtle bg-bg-base text-text-muted'
          }`}
        >
          Custom Key
        </button>
      </div>

      {sseCMode === 'custom' && (
        <div className="space-y-2 pt-1">
          {keyring.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {keyring.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => {
                    setCustomFormat(k.format);
                    setCustomValue(k.value);
                    setCustomLabel(k.label);
                  }}
                  className="text-[11px] px-2 py-0.5 rounded border border-border-subtle bg-bg-base hover:border-accent text-text-secondary"
                >
                  Use: {k.label}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={customFormat}
              onChange={(e) => setCustomFormat(e.target.value as SseCKeyFormat)}
              className="px-2.5 py-1.5 rounded-md border border-border-strong bg-bg-base text-xs text-text-primary focus:outline-none focus:border-accent"
            >
              <option value="base64">Base64 (32 bytes)</option>
              <option value="hex">Hex (64 chars)</option>
              <option value="passphrase">Passphrase (SHA-256)</option>
            </select>
            <input
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="Label (optional)"
              className="px-2.5 py-1.5 rounded-md border border-border-strong bg-bg-base text-xs text-text-primary focus:outline-none focus:border-accent"
            />
          </div>
          <div className="relative">
            <input
              type={showCustom ? 'text' : 'password'}
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              placeholder="Enter SSE-C key value"
              className="w-full pr-8 pl-2.5 py-1.5 rounded-md border border-border-strong bg-bg-base text-xs font-mono text-text-primary focus:outline-none focus:border-accent"
            />
            <button
              type="button"
              onClick={() => setShowCustom((s) => !s)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
            >
              {showCustom ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (dialog.kind === 'new-file') {
        const clean = name.trim().replace(/^\/+/, '');
        if (!clean || clean.endsWith('/')) throw new Error('Please enter a valid file name.');
        const key = joinPrefix(dialog.prefix, clean);
        const sseC = useSseC ? await resolveChosenSseC() : null;
        await onCreateFile(dialog.bucket, key, sseC);
        onClose();
      } else if (dialog.kind === 'new-folder') {
        const clean = name.trim().replace(/^\/+|\/+$/g, '');
        if (!clean) throw new Error('Please enter a folder name.');
        const folderKey = `${joinPrefix(dialog.prefix, clean)}/`;
        await onCreateFolder(dialog.bucket, folderKey);
        onClose();
      } else if (dialog.kind === 'rename') {
        const cleanKey = destKey.trim().replace(/^\/+/, '');
        if (!cleanKey) throw new Error('Destination key cannot be empty.');
        const sseC = await resolveChosenSseC();
        await onRenameMove(dialog.node, destBucket.trim() || dialog.node.bucket, cleanKey, {
          source: sseC,
          dest: sseC,
        });
        onClose();
      } else if (dialog.kind === 'copy') {
        const cleanKey = destKey.trim().replace(/^\/+/, '');
        if (!cleanKey) throw new Error('Destination key cannot be empty.');
        const sseC = await resolveChosenSseC();
        await onCopy(dialog.node, destBucket.trim() || dialog.node.bucket, cleanKey, {
          source: sseC,
          dest: sseC,
        });
        onClose();
      } else if (dialog.kind === 'delete') {
        await onDelete(dialog.nodes);
        onClose();
      } else if (dialog.kind === 'upload-options') {
        const sseC = await resolveChosenSseC();
        await onUploadWithOptions(dialog.bucket, dialog.prefix, dialog.items, sseC);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const title =
    dialog.kind === 'new-file'
      ? 'Create New File'
      : dialog.kind === 'new-folder'
        ? 'Create New Folder'
        : dialog.kind === 'rename'
          ? `Rename / Move ${dialog.node.kind === 'folder' ? 'Folder' : 'File'}`
          : dialog.kind === 'copy'
            ? 'Copy Object'
            : dialog.kind === 'delete'
              ? `Delete ${dialog.nodes.length} item${dialog.nodes.length === 1 ? '' : 's'}?`
              : `Upload ${dialog.items.length} file${dialog.items.length === 1 ? '' : 's'}`;

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={title}
      subtitle={
        dialog.kind === 'new-file' || dialog.kind === 'new-folder' || dialog.kind === 'upload-options'
          ? `${dialog.bucket}/${dialog.prefix}`
          : dialog.kind === 'rename' || dialog.kind === 'copy'
            ? `From: ${dialog.node.bucket}/${dialog.node.key}`
            : undefined
      }
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs text-text-muted hover:bg-bg-hover"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="file-action-form"
            disabled={busy}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-medium transition-colors disabled:opacity-50 ${
              dialog.kind === 'delete'
                ? 'bg-danger text-white hover:bg-danger/90'
                : 'bg-accent text-accent-fg hover:bg-accent-hover'
            }`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {dialog.kind === 'delete' && <Trash2 className="w-3.5 h-3.5" />}
            {dialog.kind === 'new-file'
              ? 'Create & Open'
              : dialog.kind === 'new-folder'
                ? 'Create Folder'
                : dialog.kind === 'rename'
                  ? 'Move / Rename'
                  : dialog.kind === 'copy'
                    ? 'Copy'
                    : dialog.kind === 'delete'
                      ? 'Delete Permanently'
                      : 'Start Upload'}
          </button>
        </div>
      }
    >
      <form id="file-action-form" onSubmit={handleSubmit} className="space-y-4">
        {dialog.kind === 'new-file' && (
          <>
            <label className="block">
              <span className="text-xs font-medium text-text-secondary">File name (relative path allowed)</span>
              <input
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="config.json"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm font-mono text-text-primary focus:outline-none focus:border-accent"
                required
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={useSseC}
                onChange={(e) => setUseSseC(e.target.checked)}
                className="accent-accent"
              />
              Encrypt with SSE-C
            </label>
            {useSseC && renderSseCSelector()}
          </>
        )}

        {dialog.kind === 'new-folder' && (
          <label className="block">
            <span className="text-xs font-medium text-text-secondary">Folder name</span>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="assets"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm font-mono text-text-primary focus:outline-none focus:border-accent"
              required
            />
          </label>
        )}

        {(dialog.kind === 'rename' || dialog.kind === 'copy') && (
          <>
            {dialog.node.kind === 'file' && (
              <label className="block">
                <span className="text-xs font-medium text-text-secondary">Destination Bucket</span>
                <input
                  type="text"
                  value={destBucket}
                  onChange={(e) => setDestBucket(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm font-mono text-text-primary focus:outline-none focus:border-accent"
                  required
                />
              </label>
            )}
            <label className="block">
              <span className="text-xs font-medium text-text-secondary">Destination Key / Path</span>
              <input
                type="text"
                autoFocus
                value={destKey}
                onChange={(e) => setDestKey(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm font-mono text-text-primary focus:outline-none focus:border-accent"
                required
              />
            </label>
            {renderSseCSelector('SSE-C Key (applied to CopySource & Destination)')}
            <p className="text-[11px] text-text-muted">
              Note: S3 implements rename/move as CopyObject + DeleteObject.
            </p>
          </>
        )}

        {dialog.kind === 'delete' && (
          <div className="space-y-3">
            <p className="text-xs text-text-secondary">
              This action cannot be undone. Folders will delete all nested objects under their prefix.
            </p>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-border-subtle bg-bg-elevated/40 divide-y divide-border-subtle">
              {dialog.nodes.map((n) => (
                <div key={n.id} className="px-3 py-1.5 text-xs font-mono text-text-primary truncate">
                  {n.kind === 'folder' ? '📁 ' : '📄 '}
                  {n.bucket}/{n.key}
                </div>
              ))}
            </div>
          </div>
        )}

        {dialog.kind === 'upload-options' && (
          <div className="space-y-3">
            <div className="max-h-40 overflow-y-auto rounded-lg border border-border-subtle bg-bg-elevated/40 divide-y divide-border-subtle">
              {dialog.items.slice(0, 50).map((it, i) => (
                <div key={i} className="px-3 py-1.5 text-xs font-mono text-text-primary truncate">
                  {it.relativePath || it.file.name}
                </div>
              ))}
              {dialog.items.length > 50 && (
                <div className="px-3 py-1.5 text-xs text-text-muted">
                  …and {dialog.items.length - 50} more files
                </div>
              )}
            </div>
            {renderSseCSelector('Upload SSE-C Encryption Key')}
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded-lg bg-danger/10 border border-danger/30 text-xs text-danger">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}
