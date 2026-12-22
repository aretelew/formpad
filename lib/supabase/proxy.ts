// Keeps the Supabase session fresh: run from the root proxy.ts on each request.
// Server Components can't write cookies, so the refreshed token is written here,
// both onto the request (for this render) and onto the response (for the browser).
//
// Signing in is optional in formpad, so nothing here redirects a signed-out user.
// A signed-in one has no use for the pages about signing in, and goes to the app.

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from './database.types';
import { supabaseEnv } from './env';

/** The pages about signing in (app/(auth)). */
const AUTH_PAGES = ['/sign-in', '/sign-up', '/reset-password'];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const onAuthPage = AUTH_PAGES.includes(request.nextUrl.pathname);
  const toApp = () => NextResponse.redirect(new URL('/', request.url));

  // Without Supabase nobody can sign in.
  const env = supabaseEnv();
  if (!env) return onAuthPage ? toApp() : response;

  const supabase = createServerClient<Database>(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        // Cache-Control and friends: keeps a CDN from caching one user's session for others.
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // Nothing may run between creating the client and getClaims(), and getClaims()
  // must stay: it is what refreshes an expired token. Without it, users get signed
  // out at random.
  const { data } = await supabase.auth.getClaims();

  // Return this exact response: an earlier one lacks the refreshed cookies.
  if (!data || !onAuthPage) return response;
  // A redirect is another response, so it takes them along.
  const redirect = toApp();
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  redirect.headers.set('Cache-Control', 'private, no-store');
  return redirect;
}
