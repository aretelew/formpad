// The sign-in page. Signing in is optional, so nothing sends people here but
// the sidebar's "Sign in" (components/AccountPill.tsx) and a Google sign-in
// that failed (app/auth/callback/route.ts).

import type { Metadata } from 'next';
import ConsentNotice from '@/components/auth/ConsentNotice';
import SignInForm from '@/components/auth/SignInForm';

export const metadata: Metadata = {
  title: 'Sign in | formpad',
  description: 'Sign in to formpad to keep your sheets on every device.',
};

export default function SignInPage() {
  return <><SignInForm /><ConsentNotice /></>;
}
