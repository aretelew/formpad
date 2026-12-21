'use client';

// Lab: the app's sheets sidebar, and a full-screen calculator, around the real
// Calculator. The panel in the top-right flips the open design questions.
// The sheets are stand-ins: each one remounts the Calculator, empty.
//
// The sidebar is the app's own (components/useSidebar.ts, Sidebar.tsx); the
// panel here tunes its motion: curve, duration, slow motion, and whether ⌘\
// animates.

import { useEffect, useState } from 'react';
import { HelpCircle, Maximize2, Minimize2, PanelLeft, Plus, Settings } from 'lucide-react';
import Calculator from '@/components/Calculator';
import Segmented from '@/components/Segmented';
import { EdgeButton } from '@/components/EdgeBar';
import { SidebarPanel } from '@/components/Sidebar';
import { SidebarCorner } from '@/components/TopBar';
import { DRAWER_EASE, PUSH_MIN, SIDEBAR_W, useSidebar, type Sidebar } from '@/components/useSidebar';
import { cn } from '@/lib/utils';

type Sheet = { id: number; name: string; group: string };
type Curve = 'drawer' | 'out' | 'inout';
type Options = {
  wide: 'push' | 'overlay';
  keys: 'cap' | 'stretch';
  barButton: 'bar' | 'none';
  curve: Curve;
  duration: number;
  slowMo: boolean;
  keyboard: 'instant' | 'animate';
};

const CURVES: Record<Curve, string> = {
  drawer: DRAWER_EASE,
  out: 'cubic-bezier(0.23, 1, 0.32, 1)',    // strong ease-out
  inout: 'cubic-bezier(0.77, 0, 0.175, 1)', // strong ease-in-out
};

const INITIAL_SHEETS: Sheet[] = [
  { id: 1, name: 'Physics hw 4', group: 'Today' },
  { id: 2, name: 'Loan payments', group: 'Today' },
  { id: 3, name: 'Calc II review', group: 'Previous 7 days' },
  { id: 4, name: 'Tip split', group: 'Previous 7 days' },
  { id: 5, name: 'Stats quiz', group: 'Older' },
];

/** A square icon button, as the keypad bar draws undo and redo. */
function BarIcon({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} onClick={onClick}
      className="flex items-center justify-center rounded border border-border px-2 py-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary/50 cursor-pointer">
      {children}
    </button>
  );
}

/** Below lg, the wordmark doesn't fit beside the calculator. */
const CORNER_MIN = 1024;

/** The sidebar button in the keypad bar, drawn like its undo and redo. It
 *  acts on press, as they do, so focus stays in the math field. */
function SidebarBarButton({ sidebar }: { sidebar: Sidebar }) {
  return (
    <EdgeButton label="Sheets" title="Sheets (⌘\)" aria-expanded={sidebar.open} aria-controls="sheets-sidebar"
      onPress={() => sidebar.toggle()}>
      <PanelLeft size={14} />
    </EdgeButton>
  );
}

export default function SidebarLab() {
  const [opts, setOpts] = useState<Options>({
    wide: 'push', keys: 'cap', barButton: 'bar',
    curve: 'drawer', duration: 300, slowMo: false, keyboard: 'instant',
  });
  const [full, setFull] = useState(false);
  const [sheets, setSheets] = useState(INITIAL_SHEETS);
  const [current, setCurrent] = useState(1);
  const [labOpen, setLabOpen] = useState(true);

  const slow = opts.slowMo ? 5 : 1;
  const sidebar = useSidebar({
    pinnedKey: 'lab.sidebar.pinned',
    overlayOnly: full || opts.wide === 'overlay',
    motion: {
      openMs: opts.duration * slow, ease: CURVES[opts.curve], minMs: 120 * slow,
      keyboardInstant: opts.keyboard === 'instant',
    },
  });
  const { width, mode, open, closeDrawer } = sidebar;
  const corner = !full && width >= CORNER_MIN;

  const pick = (id: number) => { setCurrent(id); closeDrawer(); };
  const newSheet = (via: 'pointer' | 'keyboard' = 'pointer') => {
    const id = Date.now();
    setSheets((s) => [{ id, name: 'Untitled', group: 'Today' }, ...s]);
    setCurrent(id);
    closeDrawer(via);
  };

  // ⌘\ and Escape for the drawer are the sidebar's; these are the lab's.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && e.shiftKey && key === 'f') setFull((f) => !f);
      else if (mod && e.shiftKey && key === 'o') newSheet('keyboard');
      else if (e.key === 'Escape' && full && !(mode === 'overlay' && open)) setFull(false);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const groups = [...new Set(sheets.map((s) => s.group))];

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#121212]">
      {corner && <SidebarCorner sidebar={sidebar} />}
      <SidebarPanel sidebar={sidebar} corner={corner}>
        <button onClick={() => newSheet()}
          className="mx-2.5 mb-2 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-secondary cursor-pointer">
          <Plus size={15} className="text-muted-foreground" /> New sheet
          <kbd className="ml-auto rounded border border-border px-1 text-[10px] text-muted-foreground">⌘⇧O</kbd>
        </button>
        <nav className="flex-1 overflow-y-auto px-2.5">
          {groups.map((g) => (
            <div key={g}>
              <div className="px-2.5 pb-1 pt-3 text-[11px] text-muted-foreground/70">{g}</div>
              {sheets.filter((s) => s.group === g).map((s) => (
                <button key={s.id} onClick={() => pick(s.id)}
                  className={cn('block w-full truncate rounded-md px-2.5 py-1.5 text-left cursor-pointer',
                    s.id === current ? 'bg-secondary text-foreground' : 'text-foreground/80 hover:bg-[#222]')}>
                  {s.name}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="flex flex-col border-t border-border p-2.5 text-muted-foreground">
          <button className="flex items-center gap-2 rounded-md px-2.5 py-1.5 hover:bg-[#222] hover:text-foreground cursor-pointer"><Settings size={15} /> Settings</button>
          <button className="flex items-center gap-2 rounded-md px-2.5 py-1.5 hover:bg-[#222] hover:text-foreground cursor-pointer"><HelpCircle size={15} /> Help and shortcuts</button>
        </div>
      </SidebarPanel>

      {/* ── Stage: its padding jumps, the calculator glides ─────────────── */}
      <main
        style={{ paddingLeft: full ? 0 : (mode === 'push' && open ? SIDEBAR_W : 0) + 16 }}
        className={cn('flex h-full items-center justify-center', full ? 'p-0' : 'p-4')}
      >
        <div ref={sidebar.calcRef} className={cn('flex w-full justify-center', !full && 'max-w-[780px]')}>
          <Calculator
            key={current}
            className={full ? 'h-screen w-full' : 'w-full max-w-[780px] h-[min(calc(100vh-2rem),860px)] rounded border border-border'}
            keysClassName={full && opts.keys === 'cap' ? 'mx-auto max-w-[980px]' : undefined}
            toolbarStart={opts.barButton === 'bar' && !corner && <SidebarBarButton sidebar={sidebar} />}
            toolbarEnd={
              <BarIcon label={full ? 'Exit full screen (Esc)' : 'Full screen (⌘⇧F)'} onClick={() => setFull((f) => !f)}>
                {full ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              </BarIcon>
            }
          />
        </div>
      </main>

      {/* ── Lab panel ───────────────────────────────────────────────────── */}
      <div className="fixed right-3 top-3 z-50 w-72 rounded-lg border border-[#3a3a3a] bg-[#0e0e0e] text-xs shadow-2xl">
        <button onClick={() => setLabOpen((o) => !o)}
          className="flex w-full items-center justify-between px-2.5 py-2 font-semibold text-amber-400 cursor-pointer">
          lab · sidebar + full screen <span className="text-muted-foreground">{labOpen ? '–' : '+'}</span>
        </button>
        {labOpen && (
          <div className="flex flex-col gap-2.5 border-t border-[#2a2a2a] px-2.5 pb-2.5 pt-2">
            <Option label="Curve">
              <Segmented quiet label="Curve" options={['drawer', 'out', 'inout'] as const}
                labels={{ drawer: 'iOS drawer', out: 'ease-out', inout: 'in-out (compare)' }}
                value={opts.curve} onChange={(curve) => setOpts({ ...opts, curve })} />
            </Option>
            <Option label={`Duration · ${opts.duration}ms`}>
              <div className="flex items-center gap-2">
                <input type="range" min={150} max={600} step={10} value={opts.duration} aria-label="Duration"
                  onChange={(e) => setOpts({ ...opts, duration: Number(e.target.value) })} className="flex-1 accent-primary" />
                <Segmented quiet label="Slow motion" options={['1×', '5×'] as const}
                  value={opts.slowMo ? '5×' : '1×'} onChange={(v) => setOpts({ ...opts, slowMo: v === '5×' })} />
              </div>
            </Option>
            <Option label="⌘\ shortcut">
              <Segmented quiet label="Keyboard toggle" options={['instant', 'animate'] as const}
                value={opts.keyboard} onChange={(keyboard) => setOpts({ ...opts, keyboard })} />
            </Option>
            <Option label={`Sidebar on wide screens (≥ ${PUSH_MIN}px)`}>
              <Segmented quiet label="Wide sidebar" options={['push', 'overlay'] as const} value={opts.wide} onChange={(wide) => setOpts({ ...opts, wide })} />
            </Option>
            <Option label="Full-screen keypad">
              <Segmented quiet label="Full-screen keypad" options={['cap', 'stretch'] as const} labels={{ cap: 'cap at 980px', stretch: 'stretch' }} value={opts.keys} onChange={(keys) => setOpts({ ...opts, keys })} />
            </Option>
            <Option label="Sidebar button outside the corner">
              <Segmented quiet label="Sidebar button" options={['bar', 'none'] as const} labels={{ bar: 'in keypad bar', none: 'shortcut only' }} value={opts.barButton} onChange={(barButton) => setOpts({ ...opts, barButton })} />
            </Option>
            <div className="font-math text-[11px] leading-relaxed text-muted-foreground">
              width <span className="text-foreground">{width}px</span> · full <span className="text-foreground">{String(full)}</span><br />
              sidebar <span className="text-foreground">{mode}</span> · open <span className="text-foreground">{String(open)}</span>{sidebar.reducedMotion && <><br /><span className="text-amber-400">reduced motion is on: fades, no sliding</span></>}
            </div>
            <div className="leading-relaxed text-muted-foreground">⌘\ sidebar · ⌘⇧F full screen · ⌘⇧O new sheet · Esc closes the drawer, then exits full screen</div>
          </div>
        )}
      </div>
    </div>
  );
}

function Option({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}
