import { afterEach, expect, it, vi } from 'vitest';
import { signInWithGoogle } from '@/components/auth/requests';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('sets off for Google with a way back that names the attempt', async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://auth.test');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'key');
  // As much of a browser as Supabase's client needs.
  const assign = vi.fn<(url: string) => void>();
  const document = { cookie: '', visibilityState: 'hidden', addEventListener() {} };
  const location = { origin: 'https://formpad.test', href: 'https://formpad.test/sign-in', assign };
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', { document, location, addEventListener() {} });

  expect(await signInWithGoogle()).toBeNull();

  const to = new URL(assign.mock.calls[0][0]);
  expect(to.origin + to.pathname).toBe('https://auth.test/auth/v1/authorize');
  expect(to.searchParams.get('provider')).toBe('google');
  const back = new URL(to.searchParams.get('redirect_to')!);
  expect(back.origin + back.pathname).toBe('https://formpad.test/auth/callback');
  expect(back.searchParams.get('sb_flow_id')).toBeTruthy();
});
