'use client';

// The sidebar's parts, driven by useSidebar: the corner it opens from, the
// panel with its scrim, and the keypad-bar button for where the corner
// doesn't fit. Shared by the app (AppShell) and the lab (app/lab/sidebar).
//
// The corner (toggle + wordmark) never moves: the panel slides in under it.
// Without the corner, the drawer brings its own wordmark and close button.

import { PanelLeft, PanelLeftClose } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SIDEBAR_W, type Sidebar } from './useSidebar';
import { EdgeButton } from './EdgeBar';

/** Below lg, the wordmark doesn't fit beside the calculator. */
export const CORNER_MIN = 1024;

export function Wordmark() {
  return <img src="/brand/formpad-wordmark-dark.svg" alt="formpad" draggable={false} className="h-5 w-auto select-none" />;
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

export function SidebarCorner({ sidebar }: { sidebar: Sidebar }) {
  return (
    <div className="fixed left-4 top-4 z-30 flex h-8 items-center gap-2">
      <button aria-label={sidebar.open ? 'Close sidebar' : 'Open sidebar'} title={`${sidebar.open ? 'Close' : 'Open'} sidebar (⌘\\)`}
        aria-expanded={sidebar.open} aria-controls="sheets-sidebar" onClick={() => sidebar.toggle()}
        className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground active:scale-[0.97] transition-[scale,background-color,color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer">
        <ToggleIcon sidebar={sidebar} />
      </button>
      <Wordmark />
    </div>
  );
}

/** The sidebar button in the keypad bar, drawn like its undo and redo. It
 *  acts on press, as they do, so focus stays in the math field. */
export function SidebarBarButton({ sidebar }: { sidebar: Sidebar }) {
  return (
    <EdgeButton label="Sheets" title="Sheets (⌘\)" aria-expanded={sidebar.open} aria-controls="sheets-sidebar"
      onPress={() => sidebar.toggle()}>
      <PanelLeft size={14} />
    </EdgeButton>
  );
}

/** The panel, under the corner when there is one, and the drawer's scrim. */
export function SidebarPanel({ sidebar, corner, children }: { sidebar: Sidebar; corner: boolean; children: React.ReactNode }) {
  return (
    <>
      <aside
        id="sheets-sidebar"
        ref={sidebar.panelRef}
        aria-label="Sheets sidebar"
        inert={!sidebar.open}
        style={{ width: SIDEBAR_W, ...sidebar.fadeStyle }}
        className={cn('fixed inset-y-0 left-0 z-20 flex flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sm', sidebar.panelClass)}
      >
        {corner ? (
          <div className="h-16 shrink-0" />
        ) : (
          <div className="flex h-14 shrink-0 items-center justify-between pl-5 pr-2.5">
            <Wordmark />
            <button aria-label="Close sidebar" onClick={() => sidebar.closeDrawer()}
              className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer">
              <PanelLeftClose size={17} />
            </button>
          </div>
        )}
        {children}
      </aside>
      {sidebar.mode === 'overlay' && (
        <div ref={sidebar.scrimRef} onClick={() => sidebar.closeDrawer()} aria-hidden style={sidebar.fadeStyle}
          className={cn('fixed inset-0 z-10 bg-black/50', sidebar.scrimClass)} />
      )}
    </>
  );
}
