import { useEffect, useState } from 'react';
import {
  Database,
  FileCode2,
  FileImage,
  FileText,
  KeyRound,
  Loader2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { PreviewCategory } from '../../types/s3';

function tabFileIcon(category: PreviewCategory) {
  if (category === 'image') {
    return <FileImage className="w-3.5 h-3.5 text-text-muted shrink-0" strokeWidth={1.65} />;
  }
  if (category === 'code' || category === 'markdown') {
    return <FileCode2 className="w-3.5 h-3.5 text-text-muted shrink-0" strokeWidth={1.65} />;
  }
  return <FileText className="w-3.5 h-3.5 text-text-muted shrink-0" strokeWidth={1.65} />;
}

export function EditorTabs() {
  const {
    activeBucket,
    tabs,
    activeTabId,
    setActiveTabId,
    closeTab,
    closeOtherTabs,
    closeAllTabs,
  } = useApp();
  const [menu, setMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menu]);

  if (!activeBucket && tabs.length === 0) return null;

  const browseActive = activeTabId === null;

  return (
    <div className="h-[36px] flex items-stretch bg-bg-surface border-b border-border-subtle shrink-0 select-none">
      {/* Pinned Bucket / Browser anchor view — visually distinct from document tabs */}
      <button
        type="button"
        onClick={() => setActiveTabId(null)}
        title={activeBucket ? `Browse ${activeBucket}` : 'Browse bucket'}
        className={`shrink-0 flex items-center gap-1.5 px-3.5 cursor-pointer text-[12px] whitespace-nowrap transition-colors relative border-r border-border-strong ${
          browseActive
            ? 'bg-bg-base text-text-primary font-semibold'
            : 'bg-bg-elevated/70 text-text-secondary hover:text-text-primary hover:bg-bg-hover'
        }`}
      >
        {browseActive && (
          <>
            <span className="absolute top-0 left-0 right-0 h-[2px] bg-accent" />
            <span className="absolute -bottom-px left-0 right-0 h-px bg-bg-base" />
          </>
        )}
        <Database
          className={`w-3.5 h-3.5 shrink-0 ${browseActive ? 'text-accent' : 'text-text-muted'}`}
          strokeWidth={1.75}
        />
        <span className="max-w-[160px] truncate">{activeBucket || 'Browse'}</span>
      </button>

      {/* Scrollable open file tabs strip */}
      <div className="flex-1 flex items-end overflow-x-auto min-w-0 pl-1.5 gap-1 pt-1 bg-bg-surface">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ x: e.clientX, y: e.clientY, tabId: tab.id });
              }}
              title={`${tab.bucket}/${tab.key}`}
              className={`group h-full flex items-center gap-1.5 pl-2.5 pr-1.5 rounded-t-md border-t border-x cursor-pointer text-[12px] whitespace-nowrap transition-colors relative ${
                active
                  ? 'bg-bg-base border-border-subtle text-text-primary font-medium'
                  : 'bg-transparent border-transparent text-text-muted hover:text-text-primary hover:bg-bg-hover/65'
              }`}
            >
              {active && (
                <span className="absolute -bottom-px left-0 right-0 h-px bg-bg-base" />
              )}

              {tab.loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accent shrink-0" />
              ) : (
                tabFileIcon(tab.category)
              )}

              {!tab.loading && tab.sseCKey && (
                <KeyRound className="w-3 h-3 text-text-muted shrink-0" strokeWidth={1.75} />
              )}

              <span className="max-w-[160px] truncate">{tab.name}</span>

              {tab.dirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-warning shrink-0 ml-0.5"
                  title="Unsaved changes"
                />
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                className="p-0.5 ml-0.5 rounded text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
                aria-label={`Close ${tab.name}`}
                title={`Close ${tab.name}`}
              >
                <X className="w-3 h-3" strokeWidth={1.75} />
              </button>
            </div>
          );
        })}
      </div>

      {menu && (
        <div
          style={{ top: menu.y, left: Math.min(menu.x, window.innerWidth - 160) }}
          className="fixed z-50 w-40 py-1 rounded-md border border-border-strong bg-bg-input shadow-md text-[12px]"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              closeTab(menu.tabId);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-bg-hover text-text-primary"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              closeOtherTabs(menu.tabId);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-bg-hover text-text-primary"
          >
            Close Others
          </button>
          <button
            type="button"
            onClick={() => {
              closeAllTabs();
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-bg-hover text-text-primary"
          >
            Close All
          </button>
        </div>
      )}
    </div>
  );
}
