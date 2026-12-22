import { useState } from 'react';
import { Download, ZoomIn, ZoomOut } from 'lucide-react';
import type { OpenTab } from '../../types/s3';
import { formatBytes } from '../../lib/fileTypes';

interface MediaPreviewProps {
  tab: OpenTab;
  onDownload: () => void;
}

export function MediaPreview({ tab, onDownload }: MediaPreviewProps) {
  const [zoom, setZoom] = useState(1);

  if (!tab.blobUrl) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs text-text-muted">
        No preview data loaded.
      </div>
    );
  }

  if (tab.category === 'image') {
    return (
      <div className="flex-1 flex flex-col min-h-0 bg-bg-base">
        <div className="flex items-center justify-between px-4 py-1.5 border-b border-border-subtle bg-bg-surface/60 text-xs">
          <span className="text-text-muted">
            {tab.meta?.contentType} · {formatBytes(tab.size)}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}
              className="p-1 rounded hover:bg-bg-hover text-text-secondary"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-[11px] tabular-nums text-text-secondary">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
              className="p-1 rounded hover:bg-bg-hover text-text-secondary"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-1.5 py-0.5 rounded hover:bg-bg-hover text-[11px] text-text-muted"
            >
              Reset
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto flex items-center justify-center p-6">
          <img
            src={tab.blobUrl}
            alt={tab.name}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            className="max-w-full max-h-full object-contain rounded border border-border-subtle transition-transform duration-150 bg-[repeating-conic-gradient(#e4e4e7_0%_25%,#fafafa_0%_50%)] dark:bg-[repeating-conic-gradient(#2c2f37_0%_25%,#212328_0%_50%)] bg-[length:16px_16px]"
          />
        </div>
      </div>
    );
  }

  if (tab.category === 'pdf') {
    return (
      <div className="flex-1 flex flex-col min-h-0 bg-bg-base">
        <iframe
          src={tab.blobUrl}
          title={tab.name}
          className="w-full h-full border-0 bg-white"
        />
      </div>
    );
  }

  if (tab.category === 'video') {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-bg-base">
        <video
          src={tab.blobUrl}
          controls
          className="max-w-full max-h-full rounded-lg shadow-xl border border-border-subtle"
        />
      </div>
    );
  }

  if (tab.category === 'audio') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 bg-bg-base">
        <div className="text-sm font-medium text-text-primary">{tab.name}</div>
        <div className="text-xs text-text-muted">
          {tab.meta?.contentType} · {formatBytes(tab.size)}
        </div>
        <audio src={tab.blobUrl} controls className="w-full max-w-md" />
        <button
          type="button"
          onClick={onDownload}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-strong text-xs text-text-secondary hover:bg-bg-hover"
        >
          <Download className="w-3.5 h-3.5" />
          Download
        </button>
      </div>
    );
  }

  return null;
}
