// Where signing in with Google lands. Supabase sends the browser here with a
// one-time `code` (PKCE); exchanging it sets the session cookies, then the user
// goes back to the app. If that fails, they go to the sign-in page with
// ?auth_error, which says so. A failure Supabase can't tie to an attempt skips
// this and goes to the home page, which next.config.ts sends on to the same place.

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Never cached: signing in sets one user's session cookies. */
function redirect(to: URL) {
  return NextResponse.redirect(to, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const home = new URL('/', origin);

  if (code) {
    const supabase = await createClient();
    // Which attempt this is (lib/supabase/client.ts), as another tab may have begun one since.
    const flowId = searchParams.get('sb_flow_id') ?? undefined;
    const { error } = await supabase.auth.exchangeCodeForSession(code, { flowId });
    if (!error) return redirect(home);
  }

  // Google's and Supabase's own failures come in the query string.
  const signIn = new URL('/sign-in', origin);
  const reason = searchParams.get('error_code');
  // Cancelling at Google comes back as a bare access_denied: nothing went wrong, so nothing to say.
  const cancelled = !reason && searchParams.get('error') === 'access_denied';
  if (!cancelled) signIn.searchParams.set('auth_error', reason ?? 'failed');
  return redirect(signIn);
}
