// Next 16's request hook (the file Next 15 called middleware.ts).
// It only refreshes the Supabase session; see lib/supabase/proxy.ts.

import type { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    // Every page and route, but not Next's build files, the Giac engine, or
    // static files such as images, scripts and WebAssembly.
    '/((?!_next/static|_next/image|giac/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|wasm|woff2?)$).*)',
  ],
};
