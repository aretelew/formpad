// The sign-in page. Signing in is optional, so nothing sends people here but
// the sidebar's "Sign in" (components/AccountPill.tsx) and a Google sign-in
// that failed (app/auth/callback/route.ts).

import type { Metadata } from 'next';
import SignInForm from '@/components/auth/SignInForm';
import { leaveIfSignedIn } from '@/lib/supabase/leaveIfSignedIn';

export const metadata: Metadata = {
  title: 'Sign in | formpad',
  description: 'Sign in to formpad to keep your sheets on every device.',
};

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ auth_error?: string | string[] }>;
}) {
  const { auth_error } = await searchParams;
  await leaveIfSignedIn();
  return <SignInForm initialError={auth_error ? 'That didn’t sign you in. Try again.' : null} />;
}
