'use client';

// The page around the calculator: the top bar, the sheets sidebar
// (components/Sidebar.tsx, components/useSidebar.ts) and the calculator showing
// the current sheet, docked in its column (lib/column.ts) under the top bar.
//
// Full screen (⌘⇧F, Esc leaves) hides the top bar and the sidebar: the
// sidebar becomes a drawer, opened from the keypad's bar or with ⌘\.

import { useCallback, useEffect, useState } from 'react';
import Calculator from './Calculator';
import SheetTitleMenu from './SheetTitleMenu';
import SheetsSidebar from './SheetsSidebar';
import { SidebarBarButton, SidebarPanel } from './Sidebar';
import TopBar from './TopBar';
import { useSidebar, type ToggleSource } from './useSidebar';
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
  const column = placeColumn(sidebar.width, sidebar.inset);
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

  return (
    <div className="h-screen w-full overflow-hidden">
      <TopBar sidebar={sidebar} fullScreen={fullScreen} onToggleFullScreen={() => setFullScreen((on) => !on)} />
      <SidebarPanel sidebar={sidebar} corner={!fullScreen}>
        {sheets && (
          <SheetsSidebar state={sheets} onSelect={select} onAdd={() => add()}
            onRename={sheetActions.rename} onDelete={sheetActions.remove} />
        )}
      </SidebarPanel>

      {/* The stage's padding jumps; the calculator glides (useSidebar). In
          its column it's edged by lines down both sides; filling the pane it
          runs to the window's edge. The top bar's middle, the sheet's title,
          is part of it, so the title stays centered over the calculator. */}
      <main style={{ paddingLeft: column.left, paddingRight: column.right }} className="h-full">
        <div ref={sidebar.calcRef} className="flex h-full flex-col">
          {!fullScreen && (
            <div className="flex h-16 shrink-0 items-center justify-center">
              {sheet && <SheetTitleMenu key={sheet.id} sheet={sheet} onRename={sheetActions.rename} onDelete={sheetActions.remove} />}
            </div>
          )}
          {sheet ? (
            <Calculator
              key={sheet.id}
              className={cn('min-h-0 flex-1', edges)}
              initialRows={sheet.rows}
              onRowsChange={saveRows}
              toolbarStart={fullScreen && <SidebarBarButton sidebar={sidebar} />}
            />
          ) : (
            // Before the sheets load (they live in the browser): its place, so nothing shifts.
            <div aria-hidden className={cn('min-h-0 flex-1', edges)} />
          )}
        </div>
      </main>
    </div>
  );
}
