'use client';

// Lab: a collapsible sheets sidebar and a full-screen calculator, around the
// real Calculator. The panel in the top-right flips the open design questions.
// Each sheet remounts the Calculator, so a sheet's rows don't survive a switch.
//
// The open/close motion is the app's own (components/useSidebarMotion.ts); the
// panel here tunes it: curve, duration, slow motion, and whether ⌘\ animates.

import { useCallback, useEffect, useRef, useState } from 'react';
import { HelpCircle, Maximize2, Minimize2, PanelLeft, PanelLeftClose, Plus, Settings } from 'lucide-react';
import Calculator from '@/components/Calculator';
import Segmented from '@/components/Segmented';
import { useSidebarMotion, useWindowWidth, type ToggleSource } from '@/components/useSidebarMotion';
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
  drawer: 'cubic-bezier(0.32, 0.72, 0, 1)', // iOS-like drawer (Ionic)
  out: 'cubic-bezier(0.23, 1, 0.32, 1)',    // strong ease-out
  inout: 'cubic-bezier(0.77, 0, 0.175, 1)', // strong ease-in-out
};

const SIDEBAR_W = 248;
const PUSH_MIN = 1100;   // room for the sidebar beside the 780px calculator
const CORNER_MIN = 1024; // lg: where the wordmark fits beside it, as in app/page.tsx
const PINNED_KEY = 'lab.sidebar.pinned';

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

function Wordmark({ className }: { className?: string }) {
  return <img src="/brand/formpad-wordmark-dark.svg" alt="formpad" draggable={false} className={cn('h-5 w-auto select-none', className)} />;
}

/** Two icons in one spot, crossfading: the open icon and the close icon.
 *  Tailwind v4's scale-* sets the CSS `scale` property, not `transform`, so
 *  that's what transitions. Reduced motion: opacity and blur only. */
function SwapIcon({ open, still, style }: { open: boolean; still: boolean; style: React.CSSProperties }) {
  const layer = 'absolute inset-0 flex items-center justify-center transition-[opacity,scale,filter]';
  const hidden = cn('opacity-0 blur-[2px]', !still && 'scale-90');
  return (
    <span className="relative size-[17px]">
      <span style={style} className={cn(layer, open ? hidden : 'opacity-100')}><PanelLeft size={17} /></span>
      <span style={style} className={cn(layer, open ? 'opacity-100' : hidden)}><PanelLeftClose size={17} /></span>
    </span>
  );
}

export default function SidebarLab() {
  const width = useWindowWidth(1440);
  const [opts, setOpts] = useState<Options>({
    wide: 'push', keys: 'cap', barButton: 'bar',
    curve: 'drawer', duration: 300, slowMo: false, keyboard: 'instant',
  });
  const [full, setFull] = useState(false);
  const [pinned, setPinned] = useState(false); // push mode: remembered
  const [drawer, setDrawer] = useState(false); // overlay mode: closes on its own
  const [sheets, setSheets] = useState(INITIAL_SHEETS);
  const [current, setCurrent] = useState(1);
  const [labOpen, setLabOpen] = useState(true);
  useEffect(() => { setPinned(localStorage.getItem(PINNED_KEY) === '1'); }, []);

  const mode = !full && width >= PUSH_MIN && opts.wide === 'push' ? 'push' : 'overlay';
  const open = mode === 'push' ? pinned : drawer;
  // The corner (toggle + wordmark) stays put whenever it fits; the sidebar
  // slides in under it. Where it doesn't (narrow, full screen), the drawer
  // brings its own header.
  const corner = !full && width >= CORNER_MIN;
  const showBarToggle = opts.barButton === 'bar' && !corner;

  const slow = opts.slowMo ? 5 : 1;
  const motion = useSidebarMotion({
    open, layout: mode, sidebarWidth: SIDEBAR_W,
    openMs: opts.duration * slow, ease: CURVES[opts.curve], minMs: 120 * slow,
    keyboardInstant: opts.keyboard === 'instant',
  });
  const { prepare, calcRef, scrimRef } = motion;
  const sidebarRef = motion.panelRef;
  const reducedMotion = motion.reducedMotion;

  // Where focus goes back to when the drawer closes: the button that opened it.
  // (The closed sidebar is inert, so focus inside it would fall to the page.)
  const opener = useRef<HTMLElement | null>(null);
  const returnFocus = () => {
    if (sidebarRef.current?.contains(document.activeElement)) opener.current?.focus();
  };

  const toggleSidebar = useCallback((via: ToggleSource = 'pointer') => {
    prepare(via);
    if (!sidebarRef.current?.contains(document.activeElement)) opener.current = document.activeElement as HTMLElement | null;
    else returnFocus();
    if (mode === 'push') {
      setPinned((p) => { localStorage.setItem(PINNED_KEY, p ? '0' : '1'); return !p; });
    } else setDrawer((d) => !d);
  }, [mode, prepare]);
  const closeDrawer = useCallback((via: ToggleSource = 'pointer') => {
    prepare(via); returnFocus();
    setDrawer(false);
  }, [prepare]);
  const toggleFull = useCallback(() => { setFull((f) => !f); setDrawer(false); }, []);

  const pick = (id: number) => { setCurrent(id); if (mode === 'overlay') closeDrawer(); };
  const newSheet = useCallback((via: ToggleSource = 'pointer') => {
    const id = Date.now();
    setSheets((s) => [{ id, name: 'Untitled', group: 'Today' }, ...s]);
    setCurrent(id);
    if (mode === 'overlay' && drawer) closeDrawer(via);
  }, [closeDrawer, mode, drawer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && e.key === '\\') toggleSidebar('keyboard');
      else if (mod && e.shiftKey && key === 'f') toggleFull();
      else if (mod && e.shiftKey && key === 'o') newSheet('keyboard');
      else if (e.key === 'Escape' && mode === 'overlay' && drawer) closeDrawer('keyboard');
      else if (e.key === 'Escape' && full) setFull(false);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSidebar, toggleFull, newSheet, closeDrawer, mode, drawer, full]);

  const groups = [...new Set(sheets.map((s) => s.group))];
  const iconMotion = motion.iconStyle;
  const fade = motion.fadeStyle;
  const fadeOnly = motion.fadeOnly;

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#121212]">
      {/* ── Corner: never moves ─────────────────────────────────────────── */}
      {corner && (
        <div className="fixed left-4 top-3 z-30 flex h-8 items-center gap-2">
          <button aria-label={open ? 'Close sidebar' : 'Open sidebar'} title={`${open ? 'Close' : 'Open'} sidebar (⌘\\)`}
            aria-expanded={open} aria-controls="sheets" onClick={() => toggleSidebar()}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground active:scale-[0.97] transition-[scale,background-color,color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer">
            <SwapIcon open={open} still={reducedMotion} style={iconMotion} />
          </button>
          <Wordmark />
        </div>
      )}

      {/* ── Sidebar: slides under the corner ────────────────────────────── */}
      <aside
        id="sheets"
        ref={sidebarRef}
        aria-label="Sheets"
        inert={!open}
        style={{ width: SIDEBAR_W, ...fade }}
        className={cn(
          'fixed inset-y-0 left-0 z-20 flex flex-col overflow-hidden border-r border-border bg-[#171717] text-sm',
          fadeOnly
            ? (open ? 'opacity-100' : 'pointer-events-none opacity-0')
            : cn('will-change-[translate]', open ? 'translate-x-0' : '-translate-x-full'),
        )}
      >
        {corner ? (
          <div className="h-14 shrink-0" />
        ) : (
          <div className="flex h-14 shrink-0 items-center justify-between pl-5 pr-2.5">
            <Wordmark />
            <button aria-label="Close sidebar" onClick={() => closeDrawer()}
              className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer">
              <PanelLeftClose size={17} />
            </button>
          </div>
        )}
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
      </aside>
      {mode === 'overlay' && (
        <div ref={scrimRef} onClick={() => closeDrawer()} aria-hidden style={fade}
          className={cn('fixed inset-0 z-10 bg-black/50', open ? 'opacity-100' : 'pointer-events-none opacity-0')} />
      )}

      {/* ── Stage (app/page.tsx): its padding jumps, the calculator glides ─ */}
      <main
        style={{ paddingLeft: full ? 0 : (mode === 'push' && open ? SIDEBAR_W : 0) + 16 }}
        className={cn('flex h-full items-center justify-center', full ? 'p-0' : 'p-4')}
      >
        <div ref={calcRef} className={cn('flex w-full justify-center', !full && 'max-w-[780px]')}>
          <Calculator
            key={current}
            className={full ? 'max-w-none h-screen rounded-none border-0' : undefined}
            keysClassName={full && opts.keys === 'cap' ? 'mx-auto max-w-[980px]' : undefined}
            toolbarStart={showBarToggle && (
              <BarIcon label="Sheets (⌘\)" onClick={() => toggleSidebar()}><PanelLeft size={12} /></BarIcon>
            )}
            toolbarEnd={
              <BarIcon label={full ? 'Exit full screen (Esc)' : 'Full screen (⌘⇧F)'} onClick={toggleFull}>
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
              sidebar <span className="text-foreground">{mode}</span> · open <span className="text-foreground">{String(open)}</span> · pinned <span className="text-foreground">{String(pinned)}</span>
              {reducedMotion && <><br /><span className="text-amber-400">reduced motion is on: fades, no sliding</span></>}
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
