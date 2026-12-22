import React, { useRef, useState } from 'react';

interface SplitPaneProps {
  initialLeftWidth?: number;
  minLeftWidth?: number;
  maxLeftWidth?: number;
  left: React.ReactNode;
  right: React.ReactNode;
}

export function SplitPane({
  initialLeftWidth = 268,
  minLeftWidth = 190,
  maxLeftWidth = 520,
  left,
  right,
}: SplitPaneProps) {
  const [width, setWidth] = useState(initialLeftWidth);
  const draggingRef = useRef(false);

  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startX = e.clientX;
    const startWidth = width;

    const onMove = (moveEvent: MouseEvent) => {
      if (!draggingRef.current) return;
      const delta = moveEvent.clientX - startX;
      setWidth(Math.min(maxLeftWidth, Math.max(minLeftWidth, startWidth + delta)));
    };

    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="flex flex-1 min-w-0 min-h-0 overflow-hidden">
      <div
        style={{ width }}
        className="shrink-0 min-h-0 flex flex-col border-r border-border-subtle bg-bg-surface"
      >
        {left}
      </div>
      <div
        onMouseDown={onMouseDown}
        className="w-[3px] -ml-[1.5px] shrink-0 cursor-col-resize hover:bg-accent/40 active:bg-accent transition-colors z-10"
        title="Resize sidebar"
      />
      <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-bg-base">{right}</div>
    </div>
  );
}
