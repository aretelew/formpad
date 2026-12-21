'use client';

// A sheet along the bottom of the screen, over the page: a handle, then its
// children. It closes on Escape, on a press outside it (but not on the button
// that controls it), and when the finger drags it down.
//
// Motion, as the sheets sidebar's (components/useSidebar.ts): the drawer
// curve, 300ms in and 80% of that out. It's a CSS transition, so a press
// mid-slide turns it around from where it is, and the browser shortens a
// reversal by how far it had gone. Always mounted, so it can slide back down;
// once down it goes invisible, so its shadow can't show at the screen's
// bottom edge. Reduced motion: it fades in place.

import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/lib/utils';

export default function BottomSheet({ id, label, open, onClose, className, children }: {
  /** Its element id: the button that opens it names it in `aria-controls`. */
  id: string;
  label: string;
  open: boolean;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const swipe = useSwipeToClose(onClose);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element;
      // Its own button toggles it; closing here too would open it again.
      if (!swipe.ref.current?.contains(target) && !target.closest(`[aria-controls="${id}"]`)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, id, swipe.ref]);

  return (
    <div
      ref={swipe.ref}
      {...swipe.handlers}
      id={id}
      role="group"
      aria-label={label}
      inert={!open}
      className={cn(
        'z-20 flex flex-col gap-3 bg-card border-border shadow-2xl touch-none select-none',
        'fixed inset-x-0 bottom-0 rounded-t-xl border-t px-4 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]',
        'transition-[translate,opacity,visibility] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:ease-out motion-reduce:duration-150',
        open
          ? 'translate-y-0 duration-300'
          : 'invisible pointer-events-none translate-y-full duration-[240ms] motion-reduce:translate-y-0 motion-reduce:opacity-0',
        className,
      )}
    >
      {/* The handle, with room under it so the content doesn't crowd it. */}
      <span aria-hidden className="self-center w-9 h-1 mb-3 rounded-full bg-muted-foreground/40" />
      {children}
    </div>
  );
}

/** Lets the finger drag the sheet down to close it. Down, it tracks the
 *  finger 1:1; up, past where it rests, it gives less and less (rubber band).
 *  On release it closes if dragged past a third of its height, or flicked
 *  down; otherwise it springs back. Either way its CSS transition takes it
 *  from where the finger left it. A drag starts anywhere on the sheet but its
 *  buttons, which act on press. */
function useSwipeToClose(close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; startY: number; y: number; t: number; v: number } | null>(null);

  const end = (e: React.PointerEvent, cancelled: boolean) => {
    const d = drag.current, sheet = ref.current;
    if (!d || !sheet || e.pointerId !== d.id) return;
    drag.current = null;
    const dy = e.clientY - d.startY;
    // A velocity from a finger that stopped before lifting is stale.
    const v = e.timeStamp - d.t < 100 ? d.v : 0;
    const closes = !cancelled && dy > 0 && (dy > sheet.offsetHeight / 3 || v > 0.5);
    // Apply the closed classes first, so clearing the drag's inline styles
    // starts the transition from the finger's place, not from the top.
    if (closes) flushSync(close);
    sheet.style.translate = '';
    sheet.style.transition = '';
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      const sheet = ref.current;
      if (!sheet || drag.current || (e.target as Element).closest('button')) return;
      e.preventDefault();
      // Keep the moves coming if the finger leaves the sheet.
      sheet.setPointerCapture(e.pointerId);
      // Follow the finger from where the sheet is now, even mid-slide: how
      // far it sits below its resting place on the screen's bottom edge.
      const now = sheet.getBoundingClientRect().top - (window.innerHeight - sheet.offsetHeight);
      drag.current = { id: e.pointerId, startY: e.clientY - now, y: e.clientY, t: e.timeStamp, v: 0 };
      sheet.style.transition = 'none';
      sheet.style.translate = `0 ${now}px`;
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current, sheet = ref.current;
      if (!d || !sheet || e.pointerId !== d.id) return;
      const dt = e.timeStamp - d.t;
      if (dt > 0) d.v = (e.clientY - d.y) / dt;
      d.y = e.clientY;
      d.t = e.timeStamp;
      const dy = e.clientY - d.startY;
      sheet.style.translate = `0 ${dy >= 0 ? dy : -8 * Math.log1p(-dy / 8)}px`;
    },
    onPointerUp: (e: React.PointerEvent) => end(e, false),
    onPointerCancel: (e: React.PointerEvent) => end(e, true),
  };
  return { ref, handlers };
}
