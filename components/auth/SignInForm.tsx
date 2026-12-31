'use client';

// Signing in, with an email and password or with Google (app/(auth)/sign-in).

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { FOCUS } from './focus';
import { Field, Form, Header, OrGoogle, Problem, Submit, TEXT_LINK } from './parts';
import { signInWithPassword } from './requests';
import { useFieldProblems } from './useFieldProblems';
import { useLeaveOnceSignedIn } from './useLeaveOnceSignedIn';

export default function SignInForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problems = useFieldProblems();
  useLeaveOnceSignedIn();
  // Back from a Google sign-in that failed (app/auth/callback/route.ts). Read
  // here, not by the page, which is static.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('auth_error')) return;
    setError('That didn’t sign you in. Try again.');
    // Said once: not again on a reload.
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!problems.check(e.currentTarget)) return;
    setBusy(true);
    const failure = await signInWithPassword(email.trim(), password);
    setError(failure);
    // Signed in, it stays busy until the app replaces it.
    if (failure) setBusy(false);
  }

  return (
    <div className="flex flex-col gap-5">
      <Header title="Sign in">
        Don’t have an account? <Link href="/sign-up" className={TEXT_LINK}>Sign up</Link>
      </Header>
      <Form onSubmit={submit}>
        <Problem>{error}</Problem>
        <Field label="Email" name="email" type="email" autoFocus autoComplete="email" placeholder="you@example.com"
          value={email} onText={setEmail} problems={problems} />
        <Field label="Password" name="password" type="password" autoComplete="current-password"
          value={password} onText={setPassword} problems={problems}
          aside={<Link href="/reset-password" className={cn('rounded-sm underline-offset-4 hover:underline', FOCUS)}>Forgot your password?</Link>} />
        <Submit busy={busy} busyLabel="Signing in…">Sign in</Submit>
      </Form>
      <OrGoogle onProblem={setError} />
    </div>
  );
}
