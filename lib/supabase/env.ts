// The project URL and publishable key, from .env.local (see .env.example).
// Both are safe to send to the browser: row-level security protects the data.
// Next inlines NEXT_PUBLIC_ variables at build time, so each must be read by
// its full name, not through process.env[name].

export type SupabaseEnv = { url: string; publishableKey: string };

/** The Supabase settings, or null when they aren't set (the app still works, signed out). */
export function supabaseEnv(): SupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && publishableKey ? { url, publishableKey } : null;
}

export function requireSupabaseEnv(): SupabaseEnv {
  const env = supabaseEnv();
  if (!env) {
    throw new Error(
      'Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local (see .env.example).',
    );
  }
  return env;
}
