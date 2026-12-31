// The Supabase client for code that runs in the browser (Client Components).
// createBrowserClient keeps one instance per page, so call this wherever it's needed.

import { createBrowserClient } from '@supabase/ssr';
import type { Database } from './database.types';
import { requireSupabaseEnv } from './env';

export function createClient() {
  const { url, publishableKey } = requireSupabaseEnv();
  return createBrowserClient<Database>(url, publishableKey, {
    // Has Google's sign-in come back with the attempt's id (app/auth/callback/route.ts).
    // Without it, one begun in a second tab breaks the first.
    auth: { experimental: { appendPkceFlowIdToRedirects: true } },
  });
}
