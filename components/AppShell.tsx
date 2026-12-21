'use client';

// The page around the calculator: the top bar, the sheets sidebar
// (components/Sidebar.tsx, components/useSidebar.ts) with the account at its
// foot (components/AccountPill.tsx), and the calculator showing
// the current sheet, docked in its column (lib/column.ts) under the top bar.
// It also starts sync (components/sheetSync.ts) and holds what sync and
// deleting say to the user: toasts and the question asked on first sign-in.

import { useCallback, useEffect } from 'react';
import AccountPill from './AccountPill';
import Calculator from './Calculator';
import ImportSheetsDialog from './ImportSheetsDialog';
import SheetTitleField from './SheetTitleField';
import SheetsSidebar from './SheetsSidebar';
import { SidebarPanel } from './Sidebar';
import { toast, Toaster } from './Toast';
import TopBar from './TopBar';
import { useSidebar, type ToggleSource } from './useSidebar';
import { getStore, sheetActions, useSheetEpoch, useSheets } from './useSheets';
import { startSync, useSyncState } from './sheetSync';
import { cn } from '@/lib/utils';
import { placeColumn } from '@/lib/column';
import { currentSheet } from '@/lib/sheets';
import type { Row } from '@/lib/evaluateRows';

export default function AppShell() {
  const sheets = useSheets();
  const sync = useSyncState();
  const sidebar = useSidebar();
  const { closeDrawer } = sidebar;
  const column = placeColumn(sidebar.width, sidebar.inset);
  const edges = !column.fills && 'border-x border-border';

  const select = useCallback((id: string) => { sheetActions.select(id); closeDrawer(); }, [closeDrawer]);
  const add = useCallback((via: ToggleSource = 'pointer') => { sheetActions.add(); closeDrawer(via); }, [closeDrawer]);

  useEffect(startSync, []);

  // Deleting needs no confirmation: the sheet goes to the trash, and Undo is right there.
  const remove = useCallback((id: string) => {
    const wasCurrent = sheetActions.remove(id);
    toast(getStore().owner() === null ? 'Sheet deleted' : 'Sheet moved to the trash', {
      action: { label: 'Undo', onClick: () => sheetActions.restore(id, wasCurrent) },
      timeout: 7000,
    });
  }, []);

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
  // The rows it shows came from somewhere else (a sync, another tab): it starts again from them.
  const epoch = useSheetEpoch(sheetId);
  const saveRows = useCallback((rows: Row[]) => {
    if (sheetId) sheetActions.setRows(sheetId, rows);
  }, [sheetId]);

  return (
    <div className="h-screen w-full overflow-hidden">
      <TopBar sidebar={sidebar} />
      <SidebarPanel sidebar={sidebar}>
        {sheets && (
          <SheetsSidebar state={sheets} notSaved={sync.notSaved} onSelect={select} onAdd={() => add()}
            onRename={sheetActions.rename} onDelete={remove} />
        )}
        <AccountPill />
      </SidebarPanel>

      {/* The stage's padding jumps; the calculator glides (useSidebar). In
          its column it's edged by lines down both sides; filling the pane it
          runs to the window's edge. The top bar's middle, the sheet's title,
          is part of it, so the title stays centered over the calculator. */}
      <main style={{ paddingLeft: column.left, paddingRight: column.right }} className="h-full">
        <div ref={sidebar.calcRef} className="flex h-full flex-col">
          <div className="flex h-16 shrink-0 items-center justify-center">
            {sheet && <SheetTitleField key={sheet.id} sheet={sheet} onRename={sheetActions.rename} />}
          </div>
          {sheet ? (
            <Calculator
              key={`${sheet.id}:${epoch}`}
              className={cn('min-h-0 flex-1', edges)}
              initialRows={sheet.rows}
              onRowsChange={saveRows}
            />
          ) : (
            // Before the sheets load (they live in the browser): its place, so nothing shifts.
            <div aria-hidden className={cn('min-h-0 flex-1', edges)} />
          )}
        </div>
      </main>
      <ImportSheetsDialog count={sync.importCount} />
      <Toaster />
    </div>
  );
}
