// Whether this browser had sheets saved as the page loaded, as a mark on <html>
// that CSS reads to leave out what the app is (components/About.tsx). Like the
// theme's (lib/theme.ts), it's there before anything is drawn, so someone who
// has been here before never sees that flash by.

import { SHEET_PREFIX, SHEETS_KEY } from './sheetStorage';

/** Runs in the page's head, before anything is drawn. */
export const MARK_RETURNING_SCRIPT =
  `{let back=false;try{back=Object.keys(localStorage).some((k)=>k==='${SHEETS_KEY}'||k.startsWith('${SHEET_PREFIX}'))}catch{}document.documentElement.toggleAttribute('data-returning',back)}`;
