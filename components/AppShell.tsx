'use client';

// The page around the calculator: the top bar, the sheets sidebar
// (components/Sidebar.tsx, components/useSidebar.ts) and the calculator showing
// the current sheet, docked in its column (lib/column.ts) under the top bar.
//
// Full screen (⌘⇧F, Esc leaves) hides the top bar and the sidebar: the
// sidebar becomes a drawer, opened from the keypad's bar or with ⌘\.

import { Fragment, useCallback, useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import Calculator from './Calculator';
import SheetHeader from './SheetHeader';
import SheetsSidebar from './SheetsSidebar';
import { BAR_ICON_BUTTON, SidebarBarButton, SidebarCorner, SidebarPanel } from './Sidebar';
import { SIDEBAR_W, useSidebar, type ToggleSource } from './useSidebar';
import { sheetActions, useSheets } from './useSheets';
import { cn } from '@/lib/utils';
import { placeColumn } from '@/lib/column';
import { currentSheet } from '@/lib/sheets';
import type { Row } from '@/lib/evaluateRows';

export default function AppShell() {
  const sheets = useSheets();
  const [fullScreen, setFullScreen] = useState(false);
  const sidebar = useSidebar({ pinnedKey: 'formpad.sidebar.pinned', overlayOnly: fullScreen });
  const { closeDrawer } = sidebar;
  const drawerOpen = sidebar.mode === 'overlay' && sidebar.open;
  const pushed = sidebar.mode === 'push' && sidebar.open;
  const column = placeColumn(sidebar.width, pushed ? SIDEBAR_W : 0);
  const edges = !column.fills && 'border-x border-border';

  const select = useCallback((id: string) => { sheetActions.select(id); closeDrawer(); }, [closeDrawer]);
  const add = useCallback((via: ToggleSource = 'pointer') => { sheetActions.add(); closeDrawer(via); }, [closeDrawer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const modShift = (e.metaKey || e.ctrlKey) && !e.altKey && e.shiftKey;
      const key = e.key.toLowerCase();
      if (modShift && key === 'o') add('keyboard');
      else if (modShift && key === 'f') setFullScreen((on) => !on);
      // Escape closes an open drawer first (useSidebar), and whatever else
      // has claimed it (a menu, a field being renamed).
      else if (e.key === 'Escape' && fullScreen && !drawerOpen && !e.defaultPrevented) setFullScreen(false);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [add, fullScreen, drawerOpen]);

  const sheet = sheets && currentSheet(sheets);
  const sheetId = sheet?.id;
  const saveRows = useCallback((rows: Row[]) => {
    if (sheetId) sheetActions.setRows(sheetId, rows);
  }, [sheetId]);

  const fullScreenLabel = fullScreen ? 'Exit full screen (Esc)' : 'Full screen (⌘⇧F)';
  const fullScreenButton = (
    <button aria-label={fullScreenLabel} title={fullScreenLabel} onClick={() => setFullScreen((on) => !on)} className={BAR_ICON_BUTTON}>
      {fullScreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
    </button>
  );

  return (
    <div className="h-screen w-full overflow-hidden">
      {fullScreen ? (
        // Over the sheet's top right: backed, so rows under it stay readable.
        <div className="fixed right-3 top-3 z-30 rounded-md bg-background/80 backdrop-blur-sm">{fullScreenButton}</div>
      ) : (
        <>
          {/* The top bar's line, across the window. Under the sidebar, which draws
              its own (so it slides with it), and under the drawer's scrim. */}
          <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[5] h-16 border-b border-border" />
          <SidebarCorner sidebar={sidebar} />
          <div className="fixed right-4 top-4 z-30 flex h-8 items-center">{fullScreenButton}</div>
        </>
      )}
      <SidebarPanel sidebar={sidebar} corner={!fullScreen}>
        {sheets && (
          <SheetsSidebar state={sheets} onSelect={select} onAdd={() => add()}
            onRename={sheetActions.rename} onDelete={sheetActions.remove} />
        )}
      </SidebarPanel>

      {/* The stage's padding jumps; the calculator glides (useSidebar). In
          its column it's edged by lines down both sides; filling the pane it
          runs to the window's edge. */}
      <main style={{ paddingLeft: column.left, paddingRight: column.right }} className="h-full">
        <div ref={sidebar.calcRef} className="flex h-full flex-col">
          {sheet ? (
            // A new sheet starts both afresh.
            <Fragment key={sheet.id}>
              {!fullScreen && <SheetHeader sheet={sheet} onRename={sheetActions.rename} onDelete={sheetActions.remove} />}
              <Calculator
                className={cn('min-h-0 flex-1', edges)}
                initialRows={sheet.rows}
                onRowsChange={saveRows}
                toolbarStart={fullScreen && <SidebarBarButton sidebar={sidebar} />}
              />
            </Fragment>
          ) : (
            // Before the sheets load (they live in the browser): their places, so nothing shifts.
            <>
              {!fullScreen && <div className="h-16 shrink-0" />}
              <div aria-hidden className={cn('min-h-0 flex-1', edges)} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
