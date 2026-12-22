'use client';

// The sheets sidebar's state and motion.
//
// State: wide windows push the calculator over, with the sidebar open until
// it's closed, and remember how it was left; narrower ones open it as a drawer
// over a scrim, which closes on Escape and gives focus back to what opened it.
// ⌘\ toggles.
//
// Motion, after Emil Kowalski's animation standards (the review-animations
// and choreograph skills):
// - Only the panel, the calculator, the scrim and the toggle's arrow move, all
//   by WAAPI on one clock, started on the same frame. The calculator's new
//   place is applied at once and it glides there (FLIP), so nothing is laid
//   out again per frame.
// - Each starts from where it is on screen, so a toggle mid-motion turns
//   around. A reversal near the start takes less time (never under MIN_MS).
// - Opening takes OPEN_MS; closing 80% of it (exits are shorter).
// - Only a toggle moves anything. Resizing past a breakpoint and the like
//   change the layout at once.
// - A keyboard toggle is instant.
// - Reduced motion: the panel and scrim fade (by CSS transition), nothing slides.
//
// Tailwind v4's translate-x-* sets the CSS `translate` property, not
// `transform`: animate that.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { markPinned, PINNED_KEY } from '@/lib/pinnedSidebar';
import { cn } from '@/lib/utils';
import { usePreference } from './usePreference';

/** iOS-like drawer curve (Ionic). */
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const OPEN_MS = 200;
/** The shortest a reversal near the start may take. */
const MIN_MS = 120;
/** CSS has this and PUSH_MIN too: "Where the calculator sits", app/globals.css. */
export const SIDEBAR_W = 248;
/** Wide enough for the sidebar to push the sheet over rather than cover it. */
const PUSH_MIN = 1100;

type SidebarMode = 'push' | 'overlay';
export type ToggleSource = 'pointer' | 'keyboard';

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
const useReducedMotion = () => useSyncExternalStore(subscribeReducedMotion,
  () => window.matchMedia('(prefers-reduced-motion: reduce)').matches, () => false);

function subscribeWidth(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}
/** The window's width; null until hydrated. */
const useWindowWidth = () =>
  useSyncExternalStore(subscribeWidth, () => window.innerWidth, () => null);

const parseBoolean = (v: unknown) => (typeof v === 'boolean' ? v : null);

export function useSidebar() {
  const width = useWindowWidth();
  const [pinned, setPinned] = usePreference(PINNED_KEY, parseBoolean, true);
  const [drawer, setDrawer] = useState(false);
  // Until hydrated, a closed drawer: where the pushed sidebar is open, CSS
  // shows it (lib/pinnedSidebar.ts), as only the browser knows if it is.
  const mode: SidebarMode = width !== null && width >= PUSH_MIN ? 'push' : 'overlay';
  // A drawer left open doesn't come back after a trip through push mode.
  const [modeWas, setModeWas] = useState(mode);
  if (mode !== modeWas) { setModeWas(mode); setDrawer(false); }
  const open = mode === 'push' ? pinned : drawer;
  // Before the motion, which measures where this puts things. Until hydrated,
  // `pinned` isn't what was saved, and the script in the head has marked it.
  const hydrated = width !== null;
  useLayoutEffect(() => { if (hydrated) markPinned(pinned); }, [hydrated, pinned]);
  const m = useSidebarMotion(open, mode);
  const { prepare, panelRef } = m;

  // Where focus goes back to when the sidebar closes: what opened it.
  // (The closed sidebar is inert, so focus inside it would fall to the page.)
  const opener = useRef<HTMLElement | null>(null);

  const setOpen = useCallback((next: boolean, via: ToggleSource) => {
    prepare(via);
    const focused = document.activeElement;
    if (panelRef.current?.contains(focused)) opener.current?.focus();
    else if (focused instanceof HTMLElement) opener.current = focused;
    if (mode === 'push') setPinned(next);
    else setDrawer(next);
  }, [prepare, panelRef, mode, setPinned]);

  const toggle = useCallback((via: ToggleSource = 'pointer') => setOpen(!open, via), [setOpen, open]);
  /** Closes the drawer. A pushed sidebar stays: it's where the user left it. */
  const closeDrawer = useCallback((via: ToggleSource = 'pointer') => {
    if (mode === 'overlay' && open) setOpen(false, via);
  }, [mode, open, setOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
      if (mod && e.key === '\\') toggle('keyboard');
      else if (e.key === 'Escape' && mode === 'overlay' && open) closeDrawer('keyboard');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, closeDrawer, mode, open]);

  return { mode, open, toggle, closeDrawer, ...m };
}

export type Sidebar = ReturnType<typeof useSidebar>;

/** The toggle's arrow, drawn pointing right, points the way the sidebar will go. */
const arrowRotation = (open: boolean) => (open ? '180deg' : '0deg');

function useSidebarMotion(open: boolean, mode: SidebarMode) {
  const reducedMotion = useReducedMotion();
  const panelRef = useRef<HTMLElement>(null);
  const calcRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<SVGPathElement>(null);

  // This toggle should jump, not move. It lasts one change: cleared on the
  // next frame, so later changes animate.
  const [instant, setInstant] = useState(false);
  useEffect(() => {
    if (!instant) return;
    const id = requestAnimationFrame(() => setInstant(false));
    return () => cancelAnimationFrame(id);
  }, [instant]);

  const base = instant ? 0 : OPEN_MS;
  const duration = reducedMotion ? 0 : Math.round(open ? base : base * 0.8);
  const fadeOnly = reducedMotion && !instant;

  const from = useRef<{ calc: number; panel: number; scrim: number; arrow: string } | null>(null);

  /** Right before the state change that opens or closes the sidebar: where things are now. */
  const prepare = useCallback((via: ToggleSource) => {
    setInstant(via === 'keyboard');
    const calc = calcRef.current, panel = panelRef.current, scrim = scrimRef.current, arrow = arrowRef.current;
    from.current = calc && panel && arrow
      ? {
          calc: calc.getBoundingClientRect().left,
          panel: panel.getBoundingClientRect().left,
          scrim: scrim ? Number(getComputedStyle(scrim).opacity) : 0,
          arrow: getComputedStyle(arrow).rotate,
        }
      : null;
  }, []);

  useLayoutEffect(() => {
    const calc = calcRef.current, panel = panelRef.current, arrow = arrowRef.current, start = from.current;
    from.current = null;
    if (!calc || !panel || !arrow || start === null) return;
    const scrim = scrimRef.current;
    // Measure the new places with nothing of ours running. Only cancel WAAPI
    // animations: the reduced-motion fades are CSS transitions.
    const ours = (el: Element) => el.getAnimations().filter((a) => !(a instanceof CSSTransition));
    [calc, panel, arrow, ...(scrim ? [scrim] : [])].forEach((el) => ours(el).forEach((a) => a.cancel()));
    if (duration === 0) return;
    const to = open ? 0 : -SIDEBAR_W;
    const time = fadeOnly ? duration
      : Math.max(Math.min(MIN_MS, duration), duration * Math.abs(to - start.panel) / SIDEBAR_W);
    const timing = { duration: Math.round(time), easing: EASE };
    const now = document.timeline.currentTime;
    const dx = start.calc - calc.getBoundingClientRect().left;
    if (Math.abs(dx) >= 0.5) {
      calc.animate([{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }], timing).startTime = now;
    }
    if (fadeOnly) return;
    // The panel sits at left 0, so its translate is its left edge.
    panel.animate([{ translate: `${start.panel}px 0` }, { translate: `${to}px 0` }], timing).startTime = now;
    arrow.animate([{ rotate: start.arrow }, { rotate: arrowRotation(open) }], timing).startTime = now;
    if (scrim) scrim.animate([{ opacity: start.scrim }, { opacity: open ? 1 : 0 }], timing).startTime = now;
  }, [open, mode, duration, fadeOnly]);

  // Reduced motion: the panel and scrim fade by CSS transition. Otherwise
  // they have none at all: WAAPI moves them, only on a toggle.
  const fadeStyle: React.CSSProperties = fadeOnly
    ? { transitionProperty: 'opacity', transitionDuration: '150ms', transitionTimingFunction: 'ease' }
    : {};
  const shown = open ? 'opacity-100' : 'pointer-events-none opacity-0';

  return {
    panelRef, calcRef, scrimRef, arrowRef, prepare,
    panelClass: fadeOnly ? shown : cn('will-change-[translate]', open ? 'translate-x-0' : '-translate-x-full'),
    scrimClass: shown,
    fadeStyle,
  };
}
