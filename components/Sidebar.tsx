'use client';

// The sidebar's panel and its scrim, driven by useSidebar. The panel slides in
// under the top bar's corner, its top lined up with the bar's.

import { cn } from '@/lib/utils';
import { SIDEBAR_W, type Sidebar } from './useSidebar';

/** The panel, under the top bar's corner, and the drawer's scrim. */
export function SidebarPanel({ sidebar, children }: { sidebar: Sidebar; children: React.ReactNode }) {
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
        {/* Under the corner: the top bar's height and its line, then room before the list. */}
        <div className="mb-3 h-16 shrink-0 border-b border-sidebar-border" />
        {children}
      </aside>
      {sidebar.mode === 'overlay' && (
        <div ref={sidebar.scrimRef} onClick={() => sidebar.closeDrawer()} aria-hidden style={sidebar.fadeStyle}
          className={cn('fixed inset-0 z-10 bg-black/50', sidebar.scrimClass)} />
      )}
    </>
  );
}
