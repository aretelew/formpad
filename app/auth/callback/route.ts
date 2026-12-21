// Where the sign-in email's link lands. Supabase sends the browser here with a
// one-time `code` (PKCE); exchanging it sets the session cookies, then the user
// goes back to the app. A link that fails (expired, used twice, opened in
// another browser) goes back with ?auth_error so the account pill can say so.

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const home = new URL('/', origin);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(home);
  }

  // Supabase reports its own failures (e.g. otp_expired) in the query string.
  home.searchParams.set('auth_error', searchParams.get('error_code') ?? 'link_invalid');
  return NextResponse.redirect(home);
}
