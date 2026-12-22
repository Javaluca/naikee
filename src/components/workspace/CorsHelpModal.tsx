import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CORS_SNIPPETS } from '../../lib/corsSnippets';
import { Modal } from '../ui/Modal';

export function CorsHelpModal() {
  const { showCorsHelp, corsHelpError, closeCorsHelp } = useApp();
  const [selectedId, setSelectedId] = useState(CORS_SNIPPETS[0].id);
  const [copied, setCopied] = useState(false);

  const snippet = CORS_SNIPPETS.find((s) => s.id === selectedId) ?? CORS_SNIPPETS[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(snippet.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Modal
      open={showCorsHelp}
      onClose={closeCorsHelp}
      size="lg"
      title="CORS Configuration Guide"
      subtitle="Because Naikee runs purely in the browser without a backend, your S3 endpoint must allow CORS requests (including SSE-C headers and exposed ETag)."
    >
      <div className="space-y-4">
        {corsHelpError && (
          <div className="p-3 rounded-lg border border-danger/30 bg-danger/10 text-xs text-danger break-words">
            <strong>Last error:</strong> {corsHelpError}
          </div>
        )}

        <div className="flex items-center gap-1.5 flex-wrap">
          {CORS_SNIPPETS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedId(s.id);
                setCopied(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                s.id === selectedId
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border-subtle bg-bg-elevated text-text-secondary hover:border-border-strong'
              }`}
            >
              {s.provider}
            </button>
          ))}
        </div>

        <p className="text-xs text-text-secondary">{snippet.instructions}</p>

        <div className="relative rounded-lg border border-border-strong bg-bg-base overflow-hidden">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-border-subtle bg-bg-elevated/60">
            <span className="text-[11px] font-mono text-text-muted uppercase">{snippet.language}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1 text-[11px] font-medium text-accent hover:text-accent-hover"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-3.5 text-xs font-mono text-text-primary overflow-x-auto leading-relaxed">
            {snippet.code}
          </pre>
        </div>

        <div className="text-[11px] text-text-muted space-y-1">
          <p>
            • Restrict <code>AllowedOrigins</code> to your actual app origin (e.g.{' '}
            <code>{window.location.origin}</code>) for production deployments.
          </p>
          <p>
            • <code>ExposeHeaders</code> must include <code>ETag</code> so Naikee can detect concurrent edit conflicts before saving.
          </p>
          <p>
            • If using SSE-C, ensure the endpoint uses <strong>HTTPS</strong> and allows{' '}
            <code>x-amz-server-side-encryption-customer-*</code> headers.
          </p>
        </div>
      </div>
    </Modal>
  );
}
