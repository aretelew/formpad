'use client';

// Typing in the code from the email, and asking for another (EmailCodeForm.tsx).

import { useEffect, useState } from 'react';
import { OTPInput, REGEXP_ONLY_DIGITS } from 'input-otp';
import { cn } from '@/lib/utils';
import { FOCUS } from './focus';
import { FieldError, Header, TEXT_LINK } from './parts';
import { RESEND_SECONDS, sendCode, verifyCode, type CodeSent } from './requests';
import { FLAGGED, useFieldProblems } from './useFieldProblems';

/** As set in Supabase (otp_length in supabase/config.jsonc). */
const CODE_LENGTH = 6;

const ALREADY_SENT = 'We already sent a code. Use that one, or wait to send another.';

export default function CodeStep({ signingUp, email, firstSent, onBack, onVerified }: {
  signingUp: boolean;
  email: string;
  /** How asking for the first code went. */
  firstSent: CodeSent;
  onBack: () => void;
  onVerified: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  /** About the last code asked for, when there is something to say. */
  const [notice, setNotice] = useState<{ text: string; failed?: boolean } | null>(firstSent.already ? { text: ALREADY_SENT } : null);
  const [resendAt, setResendAt] = useState(() => Date.now() + firstSent.resendIn * 1000);
  const wait = useSecondsUntil(resendAt);
  const blocked = wait > 0 || busy;
  const problems = useFieldProblems();
  const wrong = problems.has('code');

  /** Tries the code as soon as it is all there. */
  async function enter(next: string) {
    if (next === code) return;
    problems.clear('code');
    setCode(next);
    if (next.length < CODE_LENGTH) return;
    setBusy(true);
    setNotice(null);
    const failure = await verifyCode(email, next);
    setBusy(false);
    if (failure) problems.flag('code', failure);
    else onVerified();
  }

  async function resend() {
    setBusy(true);
    setNotice(null);
    const result = await sendCode(email, signingUp);
    setBusy(false);
    if ('failure' in result) {
      setNotice({ text: result.failure, failed: true });
      return;
    }
    setCode('');
    problems.clear('code');
    setResendAt(Date.now() + result.resendIn * 1000);
    setNotice({ text: result.already ? ALREADY_SENT : 'We sent a new code. An earlier code no longer works.' });
  }

  return (
    <div className="flex flex-col gap-5">
      <Header title="Check your email" onBack={onBack}>
        {signingUp ? 'Enter the code we sent to ' : 'If there’s an account for '}
        <span className="font-medium break-words text-foreground">{email}</span>
        {signingUp ? '.' : ', we sent it a code.'}
      </Header>
      <div className="flex flex-col gap-2">
        <OTPInput autoFocus maxLength={CODE_LENGTH} pattern={REGEXP_ONLY_DIGITS} inputMode="numeric" autoComplete="one-time-code"
          aria-label="Code from the email" aria-invalid={wrong} value={code} readOnly={busy} onChange={(next) => void enter(next)}
          containerClassName={cn('flex justify-center', busy && 'opacity-50', problems.shake('code'))}
          render={({ slots }) => slots.map((slot, i) => (
            <div key={i} className={cn('relative flex size-11 items-center justify-center border-y border-r border-input bg-input/30 text-lg',
              // By number: OTPInput puts its input after the boxes, so none of them is the :last-child.
              i === 0 && 'rounded-l-lg border-l', i === slots.length - 1 && 'rounded-r-lg',
              wrong && 'border-destructive',
              slot.isActive && cn('z-10', wrong ? FLAGGED : 'border-ring ring-3 ring-ring/50'))}>
              {slot.char}
              {slot.hasFakeCaret && <div className="absolute h-5 w-px animate-caret-blink bg-foreground" />}
            </div>
          ))} />
        <FieldError className="text-center">{problems.message('code')}</FieldError>
      </div>
      <div className="text-center text-sm text-muted-foreground">
        <p>
          Didn’t get it?{' '}
          {/* aria-disabled, not disabled: that would drop the focus on the click. */}
          <button type="button" aria-disabled={blocked} onClick={() => { if (!blocked) void resend(); }}
            className={blocked ? cn('cursor-default rounded-sm', FOCUS) : cn('cursor-pointer', TEXT_LINK)}>
            Send it again
          </button>
          {wait > 0 && <span aria-hidden className="tabular-nums"> ({wait}s)</span>}
        </p>
        <p role="status" className={cn('mt-2 empty:mt-0', notice?.failed && 'text-destructive')}>{notice?.text}</p>
      </div>
    </div>
  );
}

/** Whole seconds until `time` (ms since the epoch), ticking down to 0. */
function useSecondsUntil(time: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= time) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [time]);
  // Capped: before the first tick for this `time`, `now` is out of date.
  return Math.min(RESEND_SECONDS, Math.max(0, Math.ceil((time - now) / 1000)));
}
