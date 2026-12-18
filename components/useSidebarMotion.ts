'use client';

// The sidebar's open and close, shared by the app (components/AppShell.tsx)
// and the lab (app/lab/sidebar). Tuned in the lab, after Emil Kowalski's
// animation standards (the review-animations and choreograph skills):
//
// - Only the panel, the calculator and the scrim move, all by WAAPI on one
//   clock, started on the same frame. The calculator's new place is applied at
//   once and it glides there (FLIP), so nothing is laid out again per frame.
// - Each starts from where it is on screen, so a toggle mid-motion turns
//   around. A reversal near the start takes less time (never under 120ms).
// - Opening takes `openMs`; closing 80% of it (exits are shorter).
// - Only a toggle moves anything. Full screen, resizing past a breakpoint and
//   the like change the layout at once.
// - A keyboard toggle is instant, when `keyboardInstant` is set.
// - Reduced motion: the panel and scrim fade (by CSS transition), nothing slides.
//
// Tailwind v4's translate-x-* and scale-* set the CSS `translate` and `scale`
// properties, not `transform`: animate and transition those.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

/** iOS-like drawer curve (Ionic). */
export const DRAWER_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
export const useReducedMotion = () => useSyncExternalStore(subscribeReducedMotion,
  () => window.matchMedia('(prefers-reduced-motion: reduce)').matches, () => false);

function subscribeWidth(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}
/** The window's width; `serverWidth` until hydrated. */
export const useWindowWidth = (serverWidth: number) =>
  useSyncExternalStore(subscribeWidth, () => window.innerWidth, () => serverWidth);

export type ToggleSource = 'pointer' | 'keyboard';

export function useSidebarMotion({
  open, layout, sidebarWidth, openMs = 300, ease = DRAWER_EASE, minMs = 120, keyboardInstant = true,
}: {
  open: boolean;
  /** Changes when the sidebar's mode changes (push or overlay). */
  layout: string;
  sidebarWidth: number;
  openMs?: number;
  ease?: string;
  /** The shortest a reversal near the start may take. */
  minMs?: number;
  keyboardInstant?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const panelRef = useRef<HTMLElement>(null);
  const calcRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);

  // This toggle should jump, not move. It lasts one change: cleared on the
  // next frame, so later changes animate.
  const [instant, setInstant] = useState(false);
  useEffect(() => {
    if (!instant) return;
    const id = requestAnimationFrame(() => setInstant(false));
    return () => cancelAnimationFrame(id);
  }, [instant]);

  const base = instant ? 0 : openMs;
  const duration = reducedMotion ? 0 : Math.round(open ? base : base * 0.8);
  const fadeOnly = reducedMotion && !instant;

  const from = useRef<{ calc: number; panel: number; scrim: number } | null>(null);

  /** Call right before the state change that opens or closes the sidebar. */
  const prepare = useCallback((via: ToggleSource = 'pointer') => {
    setInstant(via === 'keyboard' && keyboardInstant);
    const calc = calcRef.current, panel = panelRef.current, scrim = scrimRef.current;
    from.current = calc && panel
      ? {
          calc: calc.getBoundingClientRect().left,
          panel: panel.getBoundingClientRect().left,
          scrim: scrim ? Number(getComputedStyle(scrim).opacity) : 0,
        }
      : null;
  }, [keyboardInstant]);

  useLayoutEffect(() => {
    const calc = calcRef.current, panel = panelRef.current, start = from.current;
    from.current = null;
    if (!calc || !panel || start === null) return;
    const scrim = scrimRef.current;
    // Measure the new places with nothing of ours running. Only cancel WAAPI
    // animations: the reduced-motion fades are CSS transitions.
    const ours = (el: Element) => el.getAnimations().filter((a) => !(a instanceof CSSTransition));
    [calc, panel, ...(scrim ? [scrim] : [])].forEach((el) => ours(el).forEach((a) => a.cancel()));
    if (duration === 0) return;
    const to = open ? 0 : -sidebarWidth;
    const time = fadeOnly ? duration
      : Math.max(Math.min(minMs, duration), duration * Math.abs(to - start.panel) / sidebarWidth);
    const timing = { duration: Math.round(time), easing: ease };
    const now = document.timeline.currentTime;
    const dx = start.calc - calc.getBoundingClientRect().left;
    if (Math.abs(dx) >= 0.5) {
      calc.animate([{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }], timing).startTime = now;
    }
    if (fadeOnly) return;
    // The panel sits at left 0, so its translate is its left edge.
    panel.animate([{ translate: `${start.panel}px 0` }, { translate: `${to}px 0` }], timing).startTime = now;
    if (scrim) scrim.animate([{ opacity: start.scrim }, { opacity: open ? 1 : 0 }], timing).startTime = now;
  }, [open, layout, duration, ease, fadeOnly, minMs, sidebarWidth]);

  return {
    panelRef, calcRef, scrimRef, prepare, reducedMotion, fadeOnly,
    /** For the panel and scrim: a CSS fade under reduced motion, else nothing (WAAPI moves them). */
    fadeStyle: (fadeOnly
      ? { transitionProperty: 'opacity', transitionDuration: '150ms', transitionTimingFunction: 'ease' }
      : {}) as React.CSSProperties,
    /** For the toggle icon's crossfade: the same curve, half the time. */
    iconStyle: {
      transitionDuration: `${Math.round((reducedMotion ? base : duration) / 2)}ms`,
      transitionTimingFunction: ease,
    } as React.CSSProperties,
  };
}
