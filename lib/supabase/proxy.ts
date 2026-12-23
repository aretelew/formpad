// Whose request it is, refreshing their Supabase session: run from the root proxy.ts.
// Server Components can't write cookies, so the refreshed token is written here,
// both onto the request (for this render) and onto the response (for the browser).

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from './database.types';
import { supabaseEnv } from './env';

/** Whose request it is. 'unavailable': Supabase isn't configured, so nobody can sign in. */
export type Session = 'signed-in' | 'signed-out' | 'unavailable';

/** `response` carries the refreshed cookies: return it, or a response with its cookies. */
export async function updateSession(request: NextRequest): Promise<{ session: Session; response: NextResponse }> {
  let response = NextResponse.next({ request });

  const env = supabaseEnv();
  if (!env) return { session: 'unavailable', response };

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

  // This exact response: an earlier one lacks the refreshed cookies.
  return { session: data ? 'signed-in' : 'signed-out', response };
}
