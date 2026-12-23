// Next 16's request hook (the file Next 15 called middleware.ts).
// It keeps people who can't use the pages about signing in (app/(auth)) out of
// them, so that those can be static.
//
// It runs on those pages alone: it may have to ask Supabase who someone is, and
// the page would wait for that. The app is static and reads nothing of the session
// on the server; in the browser, Supabase's client refreshes it (components/sheetSync.ts).

import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from './lib/supabase/proxy';

export async function proxy(request: NextRequest) {
  const { session, response } = await updateSession(request);
  if (session === 'signed-out') return response;

  const toApp = NextResponse.redirect(new URL('/', request.url));
  for (const cookie of response.cookies.getAll()) toApp.cookies.set(cookie);
  toApp.headers.set('Cache-Control', 'private, no-store');
  return toApp;
}

export const config = { matcher: ['/sign-in', '/sign-up', '/reset-password'] };
