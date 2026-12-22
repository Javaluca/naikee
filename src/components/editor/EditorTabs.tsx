import { useEffect, useState } from 'react';
import { FolderOpen, KeyRound, Loader2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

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
    <div className="h-[34px] flex items-end bg-bg-surface border-b border-border-subtle overflow-x-auto shrink-0 select-none">
      {/* Permanent Browse tab for folders & files */}
      <button
        type="button"
        onClick={() => setActiveTabId(null)}
        title={activeBucket ? `Browse ${activeBucket}` : 'Browse bucket'}
        className={`h-full flex items-center gap-1.5 px-3 border-r border-border-subtle cursor-pointer text-[12px] whitespace-nowrap transition-colors relative ${
          browseActive
            ? 'bg-bg-base text-text-primary font-medium'
            : 'text-text-muted hover:text-text-primary hover:bg-bg-hover/60'
        }`}
      >
        {browseActive && (
          <span className="absolute -bottom-px left-0 right-0 h-px bg-bg-base" />
        )}
        <FolderOpen className="w-3.5 h-3.5 shrink-0 text-text-muted" strokeWidth={1.65} />
        <span className="max-w-[160px] truncate">{activeBucket || 'Browse'}</span>
      </button>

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
            className={`group h-full flex items-center gap-1.5 pl-3 pr-2 border-r border-border-subtle cursor-pointer text-[12px] whitespace-nowrap transition-colors relative ${
              active
                ? 'bg-bg-base text-text-primary font-medium'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-hover/60'
            }`}
          >
            {active && (
              <span className="absolute -bottom-px left-0 right-0 h-px bg-bg-base" />
            )}

            {tab.loading && <Loader2 className="w-3 h-3 animate-spin text-accent shrink-0" />}
            {!tab.loading && tab.sseCKey && (
              <KeyRound className="w-3 h-3 text-text-muted shrink-0" strokeWidth={1.75} />
            )}

            <span className="max-w-[160px] truncate">{tab.name}</span>

            {tab.dirty ? (
              <span
                className="w-1.5 h-1.5 rounded-full bg-warning shrink-0 mx-1"
                title="Unsaved changes"
              />
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                className="p-0.5 rounded hover:bg-bg-hover text-text-muted hover:text-text-primary opacity-0 group-hover:opacity-100 transition-opacity"
                aria-label={`Close ${tab.name}`}
              >
                <X className="w-3 h-3" strokeWidth={1.75} />
              </button>
            )}
          </div>
        );
      })}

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
