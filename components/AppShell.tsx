'use client';

// The page around the calculator: the sheets sidebar (components/Sidebar.tsx,
// components/useSidebar.ts) and the calculator showing the current sheet.

import { useCallback, useEffect } from 'react';
import Calculator, { CALCULATOR_FRAME } from './Calculator';
import SheetsSidebar from './SheetsSidebar';
import { CORNER_MIN, SidebarBarButton, SidebarCorner, SidebarPanel } from './Sidebar';
import { SIDEBAR_W, useSidebar, type ToggleSource } from './useSidebar';
import { sheetActions, useSheets } from './useSheets';
import { currentSheet } from '@/lib/sheets';
import type { Row } from '@/lib/evaluateRows';

export default function AppShell() {
  const sheets = useSheets();
  const sidebar = useSidebar({ pinnedKey: 'formpad.sidebar.pinned' });
  const corner = sidebar.width >= CORNER_MIN;
  const { closeDrawer } = sidebar;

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
      {corner && <SidebarCorner sidebar={sidebar} />}
      <SidebarPanel sidebar={sidebar} corner={corner}>
        {sheets && (
          <SheetsSidebar state={sheets} onSelect={select} onAdd={() => add()}
            onRename={sheetActions.rename} onDelete={sheetActions.remove} />
        )}
      </SidebarPanel>

      {/* The stage's padding jumps; the calculator glides (useSidebar). */}
      <main
        style={{ paddingLeft: (sidebar.mode === 'push' && sidebar.open ? SIDEBAR_W : 0) + 16 }}
        className="flex h-full items-center justify-center p-4"
      >
        <div ref={sidebar.calcRef} className="flex w-full max-w-[780px] justify-center">
          {sheet ? (
            <Calculator
              key={sheet.id}
              initialRows={sheet.rows}
              onRowsChange={saveRows}
              toolbarStart={!corner && <SidebarBarButton sidebar={sidebar} />}
            />
          ) : (
            // Before the sheets load (they live in the browser): the frame, so nothing shifts.
            <div aria-hidden className={CALCULATOR_FRAME} />
          )}
        </div>
      </main>
    </div>
  );
}
