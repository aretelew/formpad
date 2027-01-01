'use client';

// The page around the calculator: the top bar, the sheets sidebar
// (components/Sidebar.tsx, components/useSidebar.ts) with the account at its
// foot (components/AccountPill.tsx), and the calculator showing
// the current sheet, docked in its column (app/globals.css) under the top bar.
// It also starts sync (components/sheetSync.ts) and holds what sync and
// deleting say to the user: toasts and the question asked on first sign-in.

import { useCallback, useEffect } from 'react';
import About from './About';
import AccountPill from './AccountPill';
import Calculator from './Calculator';
import CalculatorPlaceholder from './CalculatorPlaceholder';
import ImportSheetsDialog from './ImportSheetsDialog';
import LegalLinks from './legal/LegalLinks';
import SheetTitleField from './SheetTitleField';
import SheetsSidebar from './SheetsSidebar';
import { SidebarPanel } from './Sidebar';
import { toast, Toaster } from './Toast';
import TopBar from './TopBar';
import { useAccount } from './useAccount';
import { useSidebar, type ToggleSource } from './useSidebar';
import { getStore, sheetActions, useSheetEpoch, useSheets } from './useSheets';
import { startSync, useSyncState } from './sheetSync';
import { currentSheet, isUntouched } from '@/lib/sheets';
import type { Row } from '@/lib/rows';

/** The calculator's place under the title, edged by lines where its column has them. */
const CALCULATOR_BOX = 'min-h-0 flex-1 border-border [border-inline-width:var(--column-edge)]';

export default function AppShell() {
  const sheets = useSheets();
  const sync = useSyncState();
  const sidebar = useSidebar();
  const { closeDrawer } = sidebar;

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
  const signedIn = useAccount().status === 'signed-in';
  // Until the sheets load, too: it's in the page the server sends, and CSS leaves it out for those who've been here.
  const firstVisit = !signedIn && (!sheets || (sheets.sheets.length === 1 && isUntouched(currentSheet(sheets))));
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
        <nav aria-label="Legal" className="flex shrink-0 gap-4 px-5 pb-3 text-xs text-muted-foreground">
          <LegalLinks linkClassName="rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring" />
        </nav>
      </SidebarPanel>

      {/* The stage's padding jumps; the calculator glides (useSidebar). In
          its column it's edged by lines down both sides; filling the pane it
          runs to the window's edge. The top bar's middle, the sheet's title,
          is part of it, so the title stays centered over the calculator. */}
      <main className="calculator-column h-full">
        <div ref={sidebar.calcRef} className="relative flex h-full flex-col">
          <div className="flex h-16 shrink-0 items-center justify-center">
            {sheet && <SheetTitleField key={sheet.id} sheet={sheet} onRename={sheetActions.rename} />}
          </div>
          {sheet ? (
            <Calculator
              key={`${sheet.id}:${epoch}`}
              className={CALCULATOR_BOX}
              initialRows={sheet.rows}
              onRowsChange={saveRows}
            />
          ) : (
            <CalculatorPlaceholder className={CALCULATOR_BOX} />
          )}
          {firstVisit && <About />}
        </div>
      </main>
      <ImportSheetsDialog count={sync.importCount} />
      <Toaster />
    </div>
  );
}
