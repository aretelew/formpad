'use client';

// The page around the calculator: the sheets sidebar and the corner it opens
// from. Wide screens push the calculator over and remember whether the
// sidebar was open; narrower ones open it as a drawer over a scrim.
//
// The corner (toggle + wordmark) never moves: the sidebar slides in under it.
// Where the corner doesn't fit (below lg), the toggle is in the keypad bar and
// the drawer brings its own wordmark and close button.
//
// Motion: components/useSidebarMotion.ts. Tuned in app/lab/sidebar.

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { PanelLeft, PanelLeftClose } from 'lucide-react';
import Calculator from './Calculator';
import SheetsSidebar from './SheetsSidebar';
import { useModes, useSheets, sheetActions } from './useSheets';
import { useSidebarMotion, useWindowWidth, type ToggleSource } from './useSidebarMotion';
import { currentSheet } from '@/lib/sheets';
import { cn } from '@/lib/utils';

const SIDEBAR_W = 248;
const PUSH_MIN = 1100;   // room for the sidebar beside the 780px calculator
const CORNER_MIN = 1024; // lg: where the wordmark fits beside the calculator
const PINNED_KEY = 'formpad.sidebar.pinned';

// Whether the pushed sidebar was left open: remembered across visits.
const pinnedListeners = new Set<() => void>();
function readPinned() {
  try { return localStorage.getItem(PINNED_KEY) === '1'; } catch { return false; }
}
function writePinned(pinned: boolean) {
  try { localStorage.setItem(PINNED_KEY, pinned ? '1' : '0'); } catch { /* in memory only */ }
  pinnedListeners.forEach((l) => l());
}
function subscribePinned(l: () => void) { pinnedListeners.add(l); return () => { pinnedListeners.delete(l); }; }

function Wordmark() {
  return <img src="/brand/formpad-wordmark-dark.svg" alt="formpad" draggable={false} className="h-5 w-auto select-none" />;
}

/** Two icons in one spot, crossfading. Reduced motion: fade and blur only. */
function ToggleIcon({ open, still, style }: { open: boolean; still: boolean; style: React.CSSProperties }) {
  const layer = 'absolute inset-0 flex items-center justify-center transition-[opacity,scale,filter]';
  const hidden = cn('opacity-0 blur-[2px]', !still && 'scale-90');
  return (
    <span className="relative size-[17px]">
      <span style={style} className={cn(layer, open ? hidden : 'opacity-100')}><PanelLeft size={17} /></span>
      <span style={style} className={cn(layer, open ? 'opacity-100' : hidden)}><PanelLeftClose size={17} /></span>
    </span>
  );
}

export default function AppShell() {
  const sheets = useSheets();
  const [modes, setModes] = useModes();
  const width = useWindowWidth(1440);
  const pinned = useSyncExternalStore(subscribePinned, readPinned, () => false);
  const [drawer, setDrawer] = useState(false);

  const mode = width >= PUSH_MIN ? 'push' : 'overlay';
  const open = mode === 'push' ? pinned : drawer;
  const corner = width >= CORNER_MIN;

  const motion = useSidebarMotion({ open, layout: mode, sidebarWidth: SIDEBAR_W });
  const { prepare, panelRef, calcRef, scrimRef } = motion;

  // Where focus goes back to when the drawer closes: what opened it.
  // (The closed sidebar is inert, so focus inside it would fall to the page.)
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const focusBack = useCallback(() => {
    if (panelRef.current?.contains(document.activeElement)) opener?.focus();
  }, [opener, panelRef]);

  const toggle = useCallback((via: ToggleSource = 'pointer') => {
    prepare(via);
    if (panelRef.current?.contains(document.activeElement)) focusBack();
    else setOpener(document.activeElement as HTMLElement | null);
    if (mode === 'push') writePinned(!pinned);
    else setDrawer((d) => !d);
  }, [prepare, panelRef, focusBack, mode, pinned]);

  const closeDrawer = useCallback((via: ToggleSource = 'pointer') => {
    if (mode !== 'overlay' || !drawer) return;
    prepare(via);
    focusBack();
    setDrawer(false);
  }, [mode, drawer, prepare, focusBack]);

  const select = useCallback((id: string) => { sheetActions.select(id); closeDrawer(); }, [closeDrawer]);
  const add = useCallback((via: ToggleSource = 'pointer') => { sheetActions.add(); closeDrawer(via); }, [closeDrawer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = (e.metaKey || e.ctrlKey) && !e.altKey;
      if (mod && !e.shiftKey && e.key === '\\') toggle('keyboard');
      else if (mod && e.shiftKey && e.key.toLowerCase() === 'o') add('keyboard');
      else if (e.key === 'Escape' && mode === 'overlay' && drawer) closeDrawer('keyboard');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, add, closeDrawer, mode, drawer]);

  const sheet = sheets && currentSheet(sheets);
  const sheetId = sheet?.id;
  const saveRows = useCallback((rows: Parameters<typeof sheetActions.setRows>[1]) => {
    if (sheetId) sheetActions.setRows(sheetId, rows);
  }, [sheetId]);

  return (
    <div className="h-screen w-full overflow-hidden">
      {/* ── Corner: never moves ─────────────────────────────────────────── */}
      {corner && (
        <div className="fixed left-4 top-4 z-30 flex h-8 items-center gap-2">
          <button aria-label={open ? 'Close sidebar' : 'Open sidebar'} title={`${open ? 'Close' : 'Open'} sidebar (⌘\\)`}
            aria-expanded={open} aria-controls="sheets-sidebar" onClick={() => toggle()}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground active:scale-[0.97] transition-[scale,background-color,color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer">
            <ToggleIcon open={open} still={motion.reducedMotion} style={motion.iconStyle} />
          </button>
          <Wordmark />
        </div>
      )}

      {/* ── Sidebar: slides in under the corner ─────────────────────────── */}
      <aside
        id="sheets-sidebar"
        ref={panelRef}
        aria-label="Sheets sidebar"
        inert={!open}
        style={{ width: SIDEBAR_W, ...motion.fadeStyle }}
        className={cn(
          'fixed inset-y-0 left-0 z-20 flex flex-col overflow-hidden border-r border-border bg-[#171717] text-sm',
          motion.fadeOnly
            ? (open ? 'opacity-100' : 'pointer-events-none opacity-0')
            : cn('will-change-[translate]', open ? 'translate-x-0' : '-translate-x-full'),
        )}
      >
        {corner ? (
          <div className="h-16 shrink-0" />
        ) : (
          <div className="flex h-14 shrink-0 items-center justify-between pl-5 pr-2.5">
            <Wordmark />
            <button aria-label="Close sidebar" onClick={() => closeDrawer()}
              className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer">
              <PanelLeftClose size={17} />
            </button>
          </div>
        )}
        {sheets && (
          <SheetsSidebar state={sheets} onSelect={select} onAdd={() => add()}
            onRename={sheetActions.rename} onDelete={sheetActions.remove} />
        )}
      </aside>
      {mode === 'overlay' && (
        <div ref={scrimRef} onClick={() => closeDrawer()} aria-hidden style={motion.fadeStyle}
          className={cn('fixed inset-0 z-10 bg-black/50', open ? 'opacity-100' : 'pointer-events-none opacity-0')} />
      )}

      {/* ── Stage: its padding jumps, the calculator glides ─────────────── */}
      <main
        style={{ paddingLeft: (mode === 'push' && open ? SIDEBAR_W : 0) + 16 }}
        className="flex h-full items-center justify-center p-4"
      >
        <div ref={calcRef} className="flex w-full max-w-[780px] justify-center">
          {sheet ? (
            <Calculator
              key={sheet.id}
              initialRows={sheet.rows}
              onRowsChange={saveRows}
              modes={modes}
              onModesChange={setModes}
              toolbarStart={!corner && (
                <button aria-label="Sheets" title="Sheets (⌘\)" aria-expanded={open} aria-controls="sheets-sidebar"
                  onClick={() => toggle()}
                  className="flex items-center rounded border border-border px-2 py-1.5 text-muted-foreground hover:bg-secondary/50 hover:text-foreground cursor-pointer">
                  <PanelLeft size={12} />
                </button>
              )}
            />
          ) : (
            // Before the sheets load (they live in the browser): the frame, so nothing shifts.
            <div aria-hidden className="w-full max-w-[780px] h-[min(calc(100vh-2rem),860px)] rounded border border-border bg-background" />
          )}
        </div>
      </main>
    </div>
  );
}
