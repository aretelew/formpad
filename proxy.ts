// Next 16's request hook (the file Next 15 called middleware.ts).
// It refreshes the Supabase session (lib/supabase/proxy.ts), and keeps people who
// can't use the pages about signing in out of them, so that those can be static.
// Signing in is optional in formpad, so it never redirects a signed-out user.

import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from './lib/supabase/proxy';

/** The pages about signing in (app/(auth)). */
const AUTH_PAGES = ['/sign-in', '/sign-up', '/reset-password'];

export async function proxy(request: NextRequest) {
  const { session, response } = await updateSession(request);
  if (session === 'signed-out' || !AUTH_PAGES.includes(request.nextUrl.pathname)) return response;

  const toApp = NextResponse.redirect(new URL('/', request.url));
  for (const cookie of response.cookies.getAll()) toApp.cookies.set(cookie);
  toApp.headers.set('Cache-Control', 'private, no-store');
  return toApp;
}

export const config = {
  matcher: [
    // Every page and route, but not Next's build files, the Giac engine, or
    // static files such as images, scripts and WebAssembly.
    '/((?!_next/static|_next/image|giac/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|wasm|woff2?)$).*)',
  ],
};
