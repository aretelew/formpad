import { unstable_doesMiddlewareMatch as doesProxyMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config, proxy } from '../../proxy';

const USER = { id: 'u1', aud: 'authenticated', email: 'someone@example.test' };
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A session whose token expires in `seconds`. */
function session(seconds: number) {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return {
    access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: USER.id, exp })}.c2ln`,
    refresh_token: 'refresh', token_type: 'bearer', expires_in: seconds, expires_at: exp, user: USER,
  };
}

const visit = (path: string, saved?: ReturnType<typeof session>) =>
  proxy(new NextRequest(`https://formpad.test${path}`, {
    headers: saved ? { cookie: `sb-auth-auth-token=base64-${encode(saved)}` } : {},
  }));

const goesTo = (response: Response) => response.headers.get('location');

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://auth.test');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'key');
  // Supabase's server: a refreshed session, or whose token it is.
  vi.stubGlobal('fetch', async (url: string | URL | Request) =>
    Response.json(String(url).includes('/token') ? session(3600) : USER));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('proxy', () => {
  it('runs on the pages about signing in, and holds up nothing else', () => {
    const runs = (url: string) => doesProxyMatch({ config, nextConfig: {}, url });
    expect(['/sign-in', '/sign-up', '/reset-password'].every(runs)).toBe(true);
    expect(['/', '/auth/callback', '/auth/keep-session', '/giac/giac.wasm'].some(runs)).toBe(false);
  });

  it.each(['/sign-in', '/sign-up', '/reset-password'])('sends someone signed in from %s to the app', async (path) => {
    expect(goesTo(await visit(path, session(3600)))).toBe('https://formpad.test/');
  });

  it('leaves everyone else where they are', async () => {
    expect(goesTo(await visit('/sign-in'))).toBeNull();
  });

  it('keeps a refreshed session', async () => {
    const response = await visit('/sign-in', session(-60));
    expect(response.cookies.get('sb-auth-auth-token')?.value).toBeTruthy();
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('closes the pages about signing in without Supabase', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    expect(goesTo(await visit('/sign-in'))).toBe('https://formpad.test/');
  });
});
