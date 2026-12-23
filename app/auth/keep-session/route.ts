// Sends the session's cookies back as they came. Safari keeps a cookie that a
// script wrote for 7 days at most, and Supabase's client writes the session's on
// signing in and on each refresh; from the server they last. Without this, someone
// who stays away for a week comes back signed out.

import { DEFAULT_COOKIE_OPTIONS } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export function POST(request: NextRequest) {
  const response = new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
  for (const { name, value } of request.cookies.getAll()) {
    if (name.startsWith('sb-')) response.cookies.set(name, value, DEFAULT_COOKIE_OPTIONS);
  }
  return response;
}
