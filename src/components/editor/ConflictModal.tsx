import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { OpenTab } from '../../types/s3';
import { useTheme } from '../../context/ThemeContext';
import { ensureMonacoSetup, monaco } from './monacoSetup';
import { Modal } from '../ui/Modal';

interface ConflictModalProps {
  tab: OpenTab;
  onKeepMine: () => void;
  onLoadRemote: () => void;
  onClose: () => void;
}

export function ConflictModal({ tab, onKeepMine, onLoadRemote, onClose }: ConflictModalProps) {
  const diffRef = useRef<HTMLDivElement>(null);
  const { resolved } = useTheme();

  useEffect(() => {
    if (!tab.conflict || tab.conflict.remoteContent === undefined || !diffRef.current) return;
    ensureMonacoSetup();
    const originalModel = monaco.editor.createModel(tab.conflict.remoteContent, tab.language);
    const modifiedModel = monaco.editor.createModel(tab.currentContent ?? '', tab.language);
    const diffEditor = monaco.editor.createDiffEditor(diffRef.current, {
      theme: resolved === 'dark' ? 'naikee-dark' : 'naikee-light',
      readOnly: true,
      automaticLayout: true,
      renderSideBySide: true,
      fontSize: 12,
    });
    diffEditor.setModel({ original: originalModel, modified: modifiedModel });

    return () => {
      diffEditor.dispose();
      originalModel.dispose();
      modifiedModel.dispose();
    };
  }, [tab.conflict, tab.currentContent, tab.language, resolved]);

  if (!tab.conflict) return null;

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title="ETag Conflict Detected"
      subtitle={`"${tab.name}" was modified remotely since you opened it.`}
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onLoadRemote}
            className="px-3.5 py-1.5 rounded-lg border border-border-strong text-xs font-medium text-text-primary hover:bg-bg-hover"
          >
            Discard Mine &amp; Load Remote
          </button>
          <button
            type="button"
            onClick={onKeepMine}
            className="px-3.5 py-1.5 rounded bg-warning text-white text-xs font-medium hover:opacity-90"
          >
            Overwrite Remote With Mine
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-warning/10 border border-warning/30 text-xs text-warning">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            Local ETag: <code>{tab.etag}</code> · Remote ETag: <code>{tab.conflict.remoteEtag}</code>
          </div>
        </div>

        {tab.conflict.remoteContent !== undefined ? (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-text-muted px-1">
              <span>Left: Remote version on S3</span>
              <span>Right: Your unsaved changes</span>
            </div>
            <div
              ref={diffRef}
              className="h-[52vh] rounded-lg border border-border-strong overflow-hidden"
            />
          </div>
        ) : (
          <p className="text-xs text-text-secondary">
            Remote content could not be loaded for diffing. Choose whether to overwrite or reload.
          </p>
        )}
      </div>
    </Modal>
  );
}
