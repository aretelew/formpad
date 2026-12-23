// The Supabase client for code that runs on the server: Server Components,
// Server Actions and Route Handlers. Make a new one per request, since it
// reads that request's cookies.
//
// To check who the user is, call supabase.auth.getClaims(), which verifies the
// token. Never trust getSession() on the server: it reads the cookie unverified.

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from './database.types';
import { requireSupabaseEnv } from './env';

export async function createClient() {
  const { url, publishableKey } = requireSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components can't set cookies. One that reads the session needs
          // its page in proxy.ts's matcher, which refreshes it and can.
        }
      },
    },
  });
}
