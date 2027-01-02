'use client';

// The top bar: 64px across the window, drawn as a line under it, with the
// sidebar's corner (the wordmark and the toggle) at its left, fixed to the
// window. The sheet's title, in its middle, belongs to the calculator's column
// instead (AppShell), so it moves with the sheet. At its right, a menu: the
// theme and the legal pages.

import { cn } from '@/lib/utils';
import MoreMenu from './MoreMenu';
import type { Sidebar } from './useSidebar';
import Wordmark from './Wordmark';

const ICON_BUTTON = 'flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground active:scale-[0.97] transition-[scale,background-color,color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer';

export default function TopBar({ sidebar }: { sidebar: Sidebar }) {
  return (
    <>
      {/* Under the sidebar, which draws its own line (so it slides with it),
          and under the drawer's scrim. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[5] h-16 border-b border-border" />
      <SidebarCorner sidebar={sidebar} />
      {/* Under the drawer's scrim, too. */}
      <div className="fixed right-4 top-4 z-[6] md:right-6"><MoreMenu className={ICON_BUTTON} /></div>
    </>
  );
}

/** The wordmark, where the sign-in pages have it, and the toggle beside it.
 *  Neither moves: the sidebar slides in under them. On phones the wordmark
 *  gives its room to the sheet's title, and the toggle takes the corner. */
function SidebarCorner({ sidebar }: { sidebar: Sidebar }) {
  return (
    <div className="fixed left-4 top-4 z-30 flex h-8 items-center gap-2 md:left-6">
      <span className="hidden md:contents"><Wordmark /></span>
      <button aria-label={sidebar.open ? 'Close sidebar' : 'Open sidebar'} title={`${sidebar.open ? 'Close' : 'Open'} sidebar (⌘\\)`}
        aria-expanded={sidebar.open} aria-controls="sheets-sidebar" onClick={() => sidebar.toggle()}
        className={ICON_BUTTON}>
        <ToggleIcon sidebar={sidebar} />
      </button>
    </div>
  );
}

/** A panel with an arrow pointing the way the sidebar will go. The shapes are
 *  Lucide's PanelLeftOpen; half a turn makes it PanelLeftClose. */
function ToggleIcon({ sidebar }: { sidebar: Sidebar }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={17} height={17} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
      <path ref={sidebar.arrowRef} d="m14 9 3 3-3 3" style={{ transformOrigin: '15px 12px' }}
        className={cn('sidebar-arrow', sidebar.open && 'rotate-180')} />
    </svg>
  );
}
