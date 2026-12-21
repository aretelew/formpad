'use client';

// "Sign in", and the small form it opens, which emails a sign-in link.

import { useEffect, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { LogIn, Mail } from 'lucide-react';
import { sendSignInLink } from './useAccount';

type Form =
  | { step: 'email'; error?: string }
  | { step: 'sending' }
  | { step: 'sent'; email: string };

const LINK_ERRORS: Record<string, string> = {
  otp_expired: 'That sign-in link expired. Send a new one.',
};

/** `className` styles the button. */
export default function SignIn({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [form, setForm] = useState<Form>({ step: 'email' });

  // A link that failed comes back as ?auth_error (app/auth/callback/route.ts):
  // open the form with the reason, and take it out of the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('auth_error');
    if (!code) return;
    url.searchParams.delete('auth_error');
    window.history.replaceState(null, '', url);
    setForm({ step: 'email', error: LINK_ERRORS[code] ?? 'That sign-in link didn’t work. Send a new one.' });
    setOpen(true);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (!address) return;
    setForm({ step: 'sending' });
    const error = await sendSignInLink(address);
    setForm(error ? { step: 'email', error } : { step: 'sent', email: address });
  }

  return (
    <Popover.Root open={open} onOpenChange={(next) => {
      setOpen(next);
      if (!next && form.step === 'sent') setForm({ step: 'email' });
    }}>
      <Popover.Trigger className={className}>
        <LogIn size={15} className="shrink-0 text-muted-foreground" />
        <span className="flex-1">Sign in</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="start" sideOffset={6} className="z-40">
          <Popover.Popup className="w-[var(--anchor-width)] rounded-md border border-border bg-popover p-3 text-sm shadow-xl outline-none">
            {form.step === 'sent' ? (
              <div className="flex gap-2.5">
                <Mail size={15} className="mt-0.5 shrink-0 text-muted-foreground" />
                <p className="text-muted-foreground">
                  Check <span className="text-foreground">{form.email}</span> for a link to sign in.
                </p>
              </div>
            ) : (
              <form onSubmit={submit} className="flex flex-col gap-2">
                <Popover.Title className="text-[13px] font-medium">Sign in to save your sheets</Popover.Title>
                <input type="email" required autoFocus autoComplete="email" placeholder="you@example.com"
                  value={email} onChange={(e) => setEmail(e.target.value)} disabled={form.step === 'sending'}
                  className="h-8 rounded-md border border-border bg-background px-2.5 outline-none focus:border-primary" />
                {form.step === 'email' && form.error && (
                  <p role="alert" className="text-xs text-destructive">{form.error}</p>
                )}
                <button type="submit" disabled={form.step === 'sending'}
                  className="h-8 rounded-md bg-primary font-medium text-primary-foreground cursor-pointer hover:bg-primary/90 disabled:opacity-60">
                  {form.step === 'sending' ? 'Sending…' : 'Email me a link'}
                </button>
              </form>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
