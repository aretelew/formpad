'use client';

// The top bar: 64px across the window, drawn as a line under it, with the
// sidebar's corner (the toggle and the wordmark) at its left, fixed to the
// window. The sheet's title, in its middle, belongs to the calculator's column
// instead (AppShell), so it moves with the sheet.
//
// Full screen (⌘⇧F) hides it; a button to leave takes its place, over the
// sheet's corner.

import { Minimize2, PanelLeft, PanelLeftClose } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Wordmark } from './Sidebar';
import type { Sidebar } from './useSidebar';

const ICON_BUTTON = 'flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground active:scale-[0.97] transition-[scale,background-color,color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer';

export default function TopBar({ sidebar, fullScreen, onExitFullScreen }: {
  sidebar: Sidebar;
  fullScreen: boolean;
  onExitFullScreen: () => void;
}) {
  if (fullScreen) {
    // Backed, so the rows under it stay readable.
    return (
      <div className="fixed right-3 top-3 z-30 rounded-md bg-background/80 backdrop-blur-sm">
        <button aria-label="Exit full screen (Esc)" title="Exit full screen (Esc)" onClick={onExitFullScreen} className={ICON_BUTTON}>
          <Minimize2 size={16} />
        </button>
      </div>
    );
  }
  return (
    <>
      {/* Under the sidebar, which draws its own line (so it slides with it),
          and under the drawer's scrim. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[5] h-16 border-b border-border" />
      <SidebarCorner sidebar={sidebar} />
    </>
  );
}

/** The toggle and the wordmark. The sidebar slides in under them; on phones
 *  the wordmark gives its room to the sheet's title. */
export function SidebarCorner({ sidebar }: { sidebar: Sidebar }) {
  return (
    <div className="fixed left-4 top-4 z-30 flex h-8 items-center gap-2">
      <button aria-label={sidebar.open ? 'Close sidebar' : 'Open sidebar'} title={`${sidebar.open ? 'Close' : 'Open'} sidebar (⌘\\)`}
        aria-expanded={sidebar.open} aria-controls="sheets-sidebar" onClick={() => sidebar.toggle()}
        className={ICON_BUTTON}>
        <ToggleIcon sidebar={sidebar} />
      </button>
      <span className="hidden md:contents"><Wordmark /></span>
    </div>
  );
}

/** Two icons in one spot, crossfading. Reduced motion: fade and blur only. */
function ToggleIcon({ sidebar }: { sidebar: Sidebar }) {
  const layer = 'absolute inset-0 flex items-center justify-center transition-[opacity,scale,filter]';
  const hidden = cn('opacity-0 blur-[2px]', !sidebar.reducedMotion && 'scale-90');
  return (
    <span className="relative size-[17px]">
      <span style={sidebar.iconStyle} className={cn(layer, sidebar.open ? hidden : 'opacity-100')}><PanelLeft size={17} /></span>
      <span style={sidebar.iconStyle} className={cn(layer, sidebar.open ? 'opacity-100' : hidden)}><PanelLeftClose size={17} /></span>
    </span>
  );
}
