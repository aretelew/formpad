// The Supabase client for code that runs in the browser (Client Components).
// createBrowserClient keeps one instance per page, so call this wherever it's needed.

import { createBrowserClient } from '@supabase/ssr';
import { requireSupabaseEnv } from './env';

export function createClient() {
  const { url, publishableKey } = requireSupabaseEnv();
  return createBrowserClient(url, publishableKey);
}
