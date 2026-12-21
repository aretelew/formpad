'use client';

// The sidebar's panel and its scrim, driven by useSidebar. Shared by the app
// (AppShell) and the lab (app/lab/sidebar).
//
// The panel slides in under the top bar's corner, its top lined up with the
// bar's. Without the corner, the drawer brings its own wordmark and close
// button.

import { PanelLeftClose } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SIDEBAR_W, type Sidebar } from './useSidebar';

export function Wordmark() {
  return <img src="/brand/formpad-wordmark-dark.svg" alt="formpad" draggable={false} className="h-5 w-auto select-none" />;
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
          // Under the corner: the top bar's height and its line, then room before the list.
          <div className="mb-3 h-16 shrink-0 border-b border-sidebar-border" />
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
