import { getRedirectUrl, unstable_getResponseFromNextConfig as configResponse } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/auth/callback/route';
import nextConfig from '@/next.config';

// The request's cookies, which next/headers only has inside Next.
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value); },
  }),
}));

const VERIFIER = 'sb-auth-auth-token-code-verifier';
const SESSION = 'sb-auth-auth-token';
const encoded = (value: string) => `base64-${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
const exchange = vi.fn<(url: string, body: unknown) => Response>();

const comeBack = async (query: string) =>
  (await GET(new NextRequest(`https://formpad.test/auth/callback${query}`))).headers.get('location');

beforeEach(() => {
  jar.clear();
  // Left by the browser's client as it set off for Google.
  jar.set(VERIFIER, encoded('the-verifier'));
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://auth.test');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'key');
  exchange.mockReset().mockImplementation(() => Response.json({
    access_token: 'a.b.c', refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600,
    user: { id: 'u1', aud: 'authenticated', email: 'someone@example.test' },
  }));
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) =>
    exchange(String(url), JSON.parse(String(init?.body))));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('coming back from Google', () => {
  it('trades the code for a session and opens the app', async () => {
    expect(await comeBack('?code=the-code')).toBe('https://formpad.test/');
    expect(exchange).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('/token?grant_type=pkce'),
      expect.objectContaining({ auth_code: 'the-code', code_verifier: 'the-verifier' }));
    expect(jar.get(SESSION)).toBeTruthy();
  });

  it('finishes the attempt that came back, not the latest', async () => {
    const first = '1'.repeat(32);
    jar.set(`${SESSION}-flow-${first}-code-verifier`, encoded('the-first-verifier'));
    expect(await comeBack(`?code=the-code&sb_flow_id=${first}`)).toBe('https://formpad.test/');
    expect(exchange).toHaveBeenCalledExactlyOnceWith(
      expect.anything(), expect.objectContaining({ code_verifier: 'the-first-verifier' }));
  });

  it('is never cached', async () => {
    const response = await GET(new NextRequest('https://formpad.test/auth/callback?code=the-code'));
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it('says so when the code is refused', async () => {
    exchange.mockImplementation(() => Response.json({ error_code: 'flow_state_expired', msg: 'expired' }, { status: 400 }));
    expect(await comeBack('?code=old')).toBe('https://formpad.test/sign-in?auth_error=failed');
    expect(jar.has(SESSION)).toBe(false);
  });

  it('says so when it was begun in another browser', async () => {
    jar.clear();
    expect(await comeBack('?code=the-code')).toBe('https://formpad.test/sign-in?auth_error=failed');
  });

  it('passes on why Supabase failed', async () => {
    expect(await comeBack('?error=server_error&error_code=unexpected_failure'))
      .toBe('https://formpad.test/sign-in?auth_error=unexpected_failure');
  });

  it('takes a refusal with a reason for a failure, not for cancelling', async () => {
    expect(await comeBack('?error=access_denied&error_code=signup_disabled'))
      .toBe('https://formpad.test/sign-in?auth_error=signup_disabled');
  });

  it('says nothing of a cancelled one', async () => {
    expect(await comeBack('?error=access_denied')).toBe('https://formpad.test/sign-in');
    expect(exchange).not.toHaveBeenCalled();
  });

  it('says so when Supabase, not knowing the attempt, sends it to the home page', async () => {
    const at = async (url: string) => getRedirectUrl(await configResponse({ url, nextConfig }));
    expect(await at('https://formpad.test/?error=invalid_request&error_code=bad_oauth_state'))
      .toMatch(/^https:\/\/formpad\.test\/sign-in\?.*auth_error=failed/);
    expect(await at('https://formpad.test/')).toBeNull();
  });
});
