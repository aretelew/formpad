'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Modes } from '@/lib/modes';
import Segmented from './Segmented';
import { pressHandlers } from './press';

/** The keypad toolbar's settings button and the panel it opens with the
 *  number format and angle unit: a sheet along the bottom of the screen on a
 *  phone, a popover under the button wider up.
 *
 *  Hand-rolled rather than Base UI's Popover: its positioner places the popup
 *  inline, which the phone's bottom sheet would have to fight. */
export default function ModeSettings({ modes, onModesChange, className }: {
  modes: Modes;
  onModesChange: (modes: Modes) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // Close on Escape, or on a press anywhere outside the button and panel.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const row = 'flex items-center justify-between gap-6 text-sm sm:text-xs text-muted-foreground';
  const seg = 'w-48 sm:w-40 text-[13px] sm:text-[11px] font-medium [&>button]:py-2 sm:[&>button]:py-1.5';

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        aria-label="Settings"
        aria-expanded={open}
        aria-controls={panelId}
        {...pressHandlers(() => setOpen((o) => !o))}
        className={cn(
          'flex items-center border border-border rounded px-2 sm:px-2.5 py-1.5 cursor-pointer',
          open ? 'text-foreground bg-secondary' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <SlidersHorizontal size={12} />
      </button>

      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="Settings"
          className={cn(
            'z-20 flex flex-col gap-3 bg-card border-border shadow-2xl animate-in fade-in duration-150',
            // Phone: a sheet along the bottom of the screen, over the keypad.
            'fixed inset-x-0 bottom-0 rounded-t-xl border-t px-4 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] slide-in-from-bottom-8',
            // Wider: a popover under the button.
            'sm:absolute sm:inset-x-auto sm:bottom-auto sm:top-full sm:right-0 sm:mt-1.5 sm:rounded-lg sm:border sm:p-3 sm:slide-in-from-bottom-0 sm:zoom-in-95',
          )}
        >
          <span aria-hidden className="sm:hidden self-center w-9 h-1 rounded-full bg-muted-foreground/40" />
          <div className={row}>
            Results
            <Segmented label="Number format" className={seg} quiet
              options={['EXACT', 'DEC'] as const} labels={{ EXACT: 'exact', DEC: 'decimal' }}
              value={modes.numberFormat} onChange={(numberFormat) => onModesChange({ ...modes, numberFormat })} />
          </div>
          <div className={row}>
            Angles
            <Segmented label="Angle unit" className={seg} quiet
              options={['RAD', 'DEG'] as const} labels={{ RAD: 'radians', DEG: 'degrees' }}
              value={modes.angle} onChange={(angle) => onModesChange({ ...modes, angle })} />
          </div>
        </div>
      )}
    </div>
  );
}
