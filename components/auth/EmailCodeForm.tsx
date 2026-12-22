'use client';

// Creating an account, and resetting a password (app/(auth)/sign-up and
// reset-password): an email address, then the code sent to it, then a password,
// typed twice. The code proves the address is theirs, and signs them in.
//
// The two differ only in wording and in whether a new address gets an account.
// Signing up with an address that already has one sets that account's password.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import CodeStep from './CodeStep';
import { Field, Header, OrGoogle, Problem, Submit, TEXT_LINK } from './parts';
import { MIN_PASSWORD, sendCode, setPassword, type CodeSent } from './requests';
import { useFieldProblems } from './useFieldProblems';
import { useLeaveOnceSignedIn } from './useLeaveOnceSignedIn';

type Step = { at: 'email' } | { at: 'code'; sent: CodeSent } | { at: 'password' };

export default function EmailCodeForm({ purpose }: { purpose: 'sign-up' | 'reset' }) {
  const signingUp = purpose === 'sign-up';
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<Step>({ at: 'email' });

  switch (step.at) {
    case 'email':
      return <EmailStep signingUp={signingUp} initialEmail={email}
        onSent={(address, sent) => { setEmail(address); setStep({ at: 'code', sent }); }} />;
    case 'code':
      return <CodeStep signingUp={signingUp} email={email} firstSent={step.sent}
        onBack={() => setStep({ at: 'email' })} onVerified={() => setStep({ at: 'password' })} />;
    case 'password':
      return <PasswordStep signingUp={signingUp} email={email} />;
  }
}

function EmailStep({ signingUp, initialEmail, onSent }: {
  signingUp: boolean;
  initialEmail: string;
  onSent: (email: string, sent: CodeSent) => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [googleProblem, setGoogleProblem] = useState<string | null>(null);
  const problems = useFieldProblems();
  // Only in this step: the code signs them in with a password still to choose.
  useLeaveOnceSignedIn();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setGoogleProblem(null);
    if (!problems.check(e.currentTarget)) return;
    setBusy(true);
    const address = email.trim();
    const result = await sendCode(address, signingUp);
    setBusy(false);
    if ('failure' in result) problems.flag('email', result.failure);
    else onSent(address, result);
  }

  return (
    <div className="flex flex-col gap-5">
      <Header title={signingUp ? 'Create account' : 'Reset password'}>
        {signingUp && 'Already have an account? '}
        <Link href="/sign-in" className={TEXT_LINK}>{signingUp ? 'Sign in' : 'Back to sign in'}</Link>
      </Header>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <Problem>{googleProblem}</Problem>
        <Field label="Email" name="email" type="email" autoFocus autoComplete="email" placeholder="you@example.com"
          value={email} onText={setEmail} problems={problems} />
        <Submit busy={busy} busyLabel="Sending…">Continue</Submit>
      </form>
      {signingUp && <OrGoogle onProblem={setGoogleProblem} />}
    </div>
  );
}

function PasswordStep({ signingUp, email }: { signingUp: boolean; email: string }) {
  const router = useRouter();
  const [password, setPasswordText] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const problems = useFieldProblems();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const mismatch = confirmation === password ? null : 'The passwords don’t match.';
    if (!problems.check(e.currentTarget, { 'confirm-password': mismatch })) return;
    setBusy(true);
    const failure = await setPassword(password);
    if (failure) {
      problems.flag('password', failure);
      setBusy(false);
    } else {
      // It stays busy until the app replaces it.
      router.replace('/');
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <Header title={signingUp ? 'Choose a password' : 'Choose a new password'} />
      {/* For password managers: whose password this is. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <Field label="Password" name="password" type="password" autoFocus autoComplete="new-password"
        minLength={MIN_PASSWORD} hint={`At least ${MIN_PASSWORD} characters.`}
        value={password} problems={problems}
        // Either one may be the typo, so changing this one settles the other too.
        onText={(text) => { problems.clear('confirm-password'); setPasswordText(text); }} />
      <Field label="Confirm password" name="confirm-password" type="password" autoComplete="new-password"
        value={confirmation} onText={setConfirmation} problems={problems} />
      <Submit busy={busy} busyLabel="Saving…">{signingUp ? 'Create account' : 'Save password'}</Submit>
    </form>
  );
}
