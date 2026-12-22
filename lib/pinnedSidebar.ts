// Whether the pushed sidebar is open (it is, until it's closed), as a mark on
// <html> that CSS reads to place the sidebar and the calculator ("Where the
// calculator sits", app/globals.css). It's there before anything is drawn, so
// the page the server sends, which can't know what this browser saved, starts
// out in place.

/** Where it is saved: true or false, or nothing until it's first toggled. */
export const PINNED_KEY = 'formpad.sidebar.pinned';

/** Runs in the page's head, before anything is drawn. useSidebar keeps the mark up to date afterwards. */
export const MARK_PINNED_SCRIPT =
  `{let saved;try{saved=localStorage.getItem('${PINNED_KEY}')}catch{}document.documentElement.toggleAttribute('data-sidebar-pinned',saved!=='false')}`;

export function markPinned(pinned: boolean) {
  document.documentElement.toggleAttribute('data-sidebar-pinned', pinned);
}
