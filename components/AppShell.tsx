'use client';

// The page around the calculator: the top bar, the sheets sidebar
// (components/Sidebar.tsx, components/useSidebar.ts) and the calculator showing
// the current sheet, docked in its column (lib/column.ts) under the top bar.

import { Fragment, useCallback, useEffect } from 'react';
import Calculator from './Calculator';
import SheetHeader from './SheetHeader';
import SheetsSidebar from './SheetsSidebar';
import { SidebarCorner, SidebarPanel } from './Sidebar';
import { SIDEBAR_W, useSidebar, type ToggleSource } from './useSidebar';
import { sheetActions, useSheets } from './useSheets';
import { cn } from '@/lib/utils';
import { placeColumn } from '@/lib/column';
import { currentSheet } from '@/lib/sheets';
import type { Row } from '@/lib/evaluateRows';

export default function AppShell() {
  const sheets = useSheets();
  const sidebar = useSidebar({ pinnedKey: 'formpad.sidebar.pinned' });
  const { closeDrawer } = sidebar;
  const pushed = sidebar.mode === 'push' && sidebar.open;
  const column = placeColumn(sidebar.width, pushed ? SIDEBAR_W : 0);
  const edges = !column.fills && 'border-x border-border';

  const select = useCallback((id: string) => { sheetActions.select(id); closeDrawer(); }, [closeDrawer]);
  const add = useCallback((via: ToggleSource = 'pointer') => { sheetActions.add(); closeDrawer(via); }, [closeDrawer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        add('keyboard');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [add]);

  const sheet = sheets && currentSheet(sheets);
  const sheetId = sheet?.id;
  const saveRows = useCallback((rows: Row[]) => {
    if (sheetId) sheetActions.setRows(sheetId, rows);
  }, [sheetId]);

  return (
    <div className="h-screen w-full overflow-hidden">
      {/* The top bar's line, across the window. Under the sidebar, which draws
          its own (so it slides with it), and under the drawer's scrim. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[5] h-16 border-b border-border" />
      <SidebarCorner sidebar={sidebar} />
      <SidebarPanel sidebar={sidebar} corner>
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
              <SheetHeader sheet={sheet} onRename={sheetActions.rename} onDelete={sheetActions.remove} />
              <Calculator
                className={cn('min-h-0 flex-1', edges)}
                initialRows={sheet.rows}
                onRowsChange={saveRows}
              />
            </Fragment>
          ) : (
            // Before the sheets load (they live in the browser): their places, so nothing shifts.
            <>
              <div className="h-16 shrink-0" />
              <div aria-hidden className={cn('min-h-0 flex-1', edges)} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
