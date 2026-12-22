import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { generateId } from '../../lib/crypto';
import { resolveSseC } from '../../lib/ssec';
import type { SseCKeyFormat } from '../../types/workspace';
import { Modal } from '../ui/Modal';

export function SseCPromptModal() {
  const { sseCPrompt, answerSseCPrompt } = useApp();
  const [label, setLabel] = useState('');
  const [format, setFormat] = useState<SseCKeyFormat>('base64');
  const [value, setValue] = useState('');
  const [showValue, setShowValue] = useState(false);
  const [saveToKeyring, setSaveToKeyring] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sseCPrompt) {
      setLabel('');
      setFormat('base64');
      setValue('');
      setShowValue(false);
      setSaveToKeyring(true);
      setError(null);
    }
  }, [sseCPrompt]);

  if (!sseCPrompt) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const keyObj = {
      id: generateId(),
      label: label.trim() || `Key ${new Date().toLocaleTimeString()}`,
      format,
      value: value.trim(),
    };
    try {
      await resolveSseC(keyObj);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid SSE-C key.');
      return;
    }
    answerSseCPrompt({ key: keyObj, saveToKeyring });
  };

  return (
    <Modal
      open={Boolean(sseCPrompt)}
      onClose={() => answerSseCPrompt(null)}
      size="md"
      title={sseCPrompt.title}
      subtitle={`${sseCPrompt.bucket}/${sseCPrompt.key}`}
      footer={
        <div className="flex items-center justify-between w-full">
          <div>
            {sseCPrompt.allowSkip && (
              <button
                type="button"
                onClick={() => answerSseCPrompt({ skip: true })}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-text-secondary hover:bg-bg-hover border border-border-subtle"
              >
                Try without SSE-C
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => answerSseCPrompt(null)}
              className="px-3 py-1.5 rounded-lg text-xs text-text-muted hover:bg-bg-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="ssec-prompt-form"
              className="px-3.5 py-1.5 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover"
            >
              Apply Key
            </button>
          </div>
        </div>
      }
    >
      <form id="ssec-prompt-form" onSubmit={handleSubmit} className="space-y-4">
        {sseCPrompt.description && (
          <p className="text-xs text-text-secondary">{sseCPrompt.description}</p>
        )}
        {sseCPrompt.initialError && (
          <div className="p-2.5 rounded-lg bg-warning/10 border border-warning/30 text-[11px] text-warning break-words">
            {sseCPrompt.initialError}
          </div>
        )}

        {sseCPrompt.availableKeys.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-text-muted uppercase tracking-wide">
              Saved Keyring
            </div>
            <div className="flex flex-col gap-1.5">
              {sseCPrompt.availableKeys.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => answerSseCPrompt({ key: k })}
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-border-subtle bg-bg-elevated/50 hover:border-accent text-left transition-colors"
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-text-primary">
                    <KeyRound className="w-3.5 h-3.5 text-accent" />
                    {k.label}
                  </span>
                  <span className="text-[10px] uppercase text-text-muted">{k.format}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="border-t border-border-subtle pt-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-text-secondary">Format</span>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as SseCKeyFormat)}
                className="mt-1 w-full px-3 py-1.5 rounded-lg border border-border-strong bg-bg-base text-xs text-text-primary focus:outline-none focus:border-accent"
              >
                <option value="base64">Base64 (32 bytes)</option>
                <option value="hex">Hex (64 chars)</option>
                <option value="passphrase">Passphrase (SHA-256)</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-text-secondary">Label (optional)</span>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Archive Key"
                className="mt-1 w-full px-3 py-1.5 rounded-lg border border-border-strong bg-bg-base text-xs text-text-primary focus:outline-none focus:border-accent"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-text-secondary">SSE-C Key</span>
            <div className="relative mt-1">
              <input
                type={showValue ? 'text' : 'password'}
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Enter customer-provided encryption key"
                className="w-full pr-9 pl-3 py-2 rounded-lg border border-border-strong bg-bg-base text-xs font-mono text-text-primary focus:outline-none focus:border-accent"
                required
              />
              <button
                type="button"
                onClick={() => setShowValue((s) => !s)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
              >
                {showValue ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </label>

          <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={saveToKeyring}
              onChange={(e) => setSaveToKeyring(e.target.checked)}
              className="accent-accent"
            />
            Remember this key in this workspace&apos;s keyring
          </label>

          {error && <div className="text-xs text-danger">{error}</div>}
        </div>
      </form>
    </Modal>
  );
}
