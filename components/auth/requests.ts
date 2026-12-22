// What the auth forms ask of Supabase. What went wrong comes back worded for the
// user; except from sendCode, null means nothing did.

import type { AuthError } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

/** Supabase itself accepts shorter ones, unless its settings say otherwise. */
export const MIN_PASSWORD = 8;

export const BAD_EMAIL = 'Enter a valid email address.';

function explain(error: AuthError): string {
  if (error.name === 'AuthRetryableFetchError') return 'Couldn’t reach the server. Check your connection and try again.';
  switch (error.code) {
    case 'invalid_credentials':
      return 'Invalid email or password. If you never set a password, choose “Forgot your password?”.';
    case 'otp_expired':
      return 'That code is invalid or expired.';
    case 'over_request_rate_limit':
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'over_email_send_rate_limit':
      return 'We’re sending too many emails right now. Try again in a little while.';
    case 'email_address_invalid':
    case 'validation_failed':
      return BAD_EMAIL;
    case 'weak_password':
      // Says what is missing.
      return error.message;
  }
  // Supabase's own words are for developers.
  console.error('[auth]', error.code, error.message);
  return 'Something went wrong. Try again shortly.';
}

export async function signInWithPassword(email: string, password: string): Promise<string | null> {
  const { error } = await createClient().auth.signInWithPassword({ email, password });
  return error && explain(error);
}

/** Leaves for Google's sign-in, which comes back to app/auth/callback. */
export async function signInWithGoogle(): Promise<string | null> {
  const { error } = await createClient().auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      // Always ask which account, rather than taking the only one signed in to Google.
      queryParams: { prompt: 'select_account' },
    },
  });
  return error && explain(error);
}

/** Supabase's own minimum gap between two emails to one address. */
export const RESEND_SECONDS = 60;

/** A code is on its way. `already`: from an earlier request, too recent to send
 *  another. `resendIn`: seconds until one can be. */
export type CodeSent = { already: boolean; resendIn: number };

/** Emails a code. With `createAccount`, a new address gets an account; without,
 *  it is sent nothing, and this doesn't let on that the account doesn't exist. */
export async function sendCode(email: string, createAccount: boolean): Promise<CodeSent | { failure: string }> {
  const { error } = await createClient().auth.signInWithOtp({ email, options: { shouldCreateUser: createAccount } });
  if (!error || (!createAccount && error.code === 'otp_disabled')) return { already: false, resendIn: RESEND_SECONDS };
  // Two limits share this code. The one per address says how many seconds to
  // wait; the one on all of formpad's emails doesn't.
  const seconds = error.code === 'over_email_send_rate_limit' && /(\d+) second/.exec(error.message);
  if (seconds) return { already: true, resendIn: Number(seconds[1]) };
  return { failure: explain(error) };
}

/** The right code signs its owner in: the address is theirs. */
export async function verifyCode(email: string, code: string): Promise<string | null> {
  const { error } = await createClient().auth.verifyOtp({ email, token: code, type: 'email' });
  return error && explain(error);
}

export async function setPassword(password: string): Promise<string | null> {
  const { error } = await createClient().auth.updateUser({ password });
  // Resetting to the password they already had is fine.
  if (error?.code === 'same_password') return null;
  return error && explain(error);
}
