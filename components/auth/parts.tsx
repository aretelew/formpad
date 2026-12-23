'use client';

// The pieces the auth forms are made of.

import { useId, useSyncExternalStore } from 'react';
import { ChevronLeft, CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { FOCUS } from './focus';
import { signInWithGoogle } from './requests';
import { FLAGGED, type FieldProblems } from './useFieldProblems';

export const TEXT_LINK = cn('rounded-sm underline underline-offset-4 hover:text-foreground', FOCUS);

/** The screen's title and a line about it. */
export function Header({ title, onBack, children }: {
  title: string;
  /** Shows an arrow beside the title, back to the step before. */
  onBack?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="relative flex flex-col gap-2 text-center">
      {onBack && (
        <button type="button" onClick={onBack} aria-label="Back to email"
          className={cn('absolute -top-1 -left-2 flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground', FOCUS)}>
          <ChevronLeft aria-hidden size={24} />
        </button>
      )}
      <h1 className="text-xl font-bold">{title}</h1>
      {children && <p className="text-sm text-pretty text-muted-foreground">{children}</p>}
    </div>
  );
}

/** What went wrong with the whole form, above its fields. */
export function Problem({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <div role="alert" className="flex items-center gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
      <CircleAlert aria-hidden size={16} className="shrink-0" />
      <p>{children}</p>
    </div>
  );
}

/** What went wrong with one field, under it. */
export function FieldError({ id, className, children }: { id?: string; className?: string; children: string | null }) {
  if (!children) return null;
  return <p id={id} role="alert" className={cn('text-sm text-destructive', className)}>{children}</p>;
}

/** A labeled text field. `aside` sits across from the label, `hint` and
 *  what is wrong with it under the field. */
export function Field({ label, aside, hint, problems, onText, ...input }: {
  label: string;
  name: string;
  aside?: React.ReactNode;
  hint?: string;
  problems: FieldProblems;
  onText: (text: string) => void;
} & React.ComponentProps<'input'>) {
  const id = useId();
  const invalid = problems.has(input.name);
  const message = problems.message(input.name);
  const described = [hint && `${id}-hint`, message && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-sm">
        <label htmlFor={id} className="font-medium">{label}</label>
        {aside}
      </div>
      {/* 16px on a phone, where iOS zooms into anything smaller. */}
      <input id={id} required aria-invalid={invalid} aria-describedby={described || undefined} {...input}
        onChange={(e) => { problems.clear(input.name); onText(e.target.value); }}
        className={cn('h-10 w-full rounded-lg border bg-input/30 px-3 text-base outline-none transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-muted-foreground md:text-sm',
          invalid ? FLAGGED : 'border-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
          problems.shake(input.name))} />
      {hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
      <FieldError id={`${id}-error`}>{message}</FieldError>
    </div>
  );
}

/** A form's box. The script sends it, never the browser: should the browser do so
 *  anyway (a password manager may), POST keeps what was typed out of the address. */
export function Form(props: Omit<React.ComponentProps<'form'>, 'method' | 'noValidate' | 'className'>) {
  return <form {...props} method="post" noValidate className="flex flex-col gap-5" />;
}

const never = () => () => {};
/** Whether the page's script runs yet: until then the browser would send the form itself. */
const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

/** Disabled until the script can take the form, which stops Enter too. It doesn't
 *  look it: that is a moment, and the button would flicker. */
export function Submit({ busy, busyLabel, children }: { busy: boolean; busyLabel: string; children: string }) {
  const hydrated = useHydrated();
  return (
    <Button type="submit" disabled={busy || !hydrated}
      className={cn('h-10 w-full cursor-pointer hover:bg-primary/90', !hydrated && 'disabled:opacity-100')}>
      {busy ? busyLabel : children}
    </Button>
  );
}

/** Off until Google is set up in the hosted Supabase project (Authentication,
 *  Providers). Without that, its button only leads to an error. */
const GOOGLE_IS_SET_UP: boolean = false;

/** "or", and the way in through Google. `onProblem` hears what went wrong, or
 *  null as it starts. */
export function OrGoogle({ onProblem }: { onProblem: (problem: string | null) => void }) {
  if (!GOOGLE_IS_SET_UP) return null;

  async function go() {
    onProblem(null);
    onProblem(await signInWithGoogle());
  }

  return (
    <>
      <div className="flex items-center gap-2 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-input after:h-px after:flex-1 after:bg-input">or</div>
      <Button type="button" variant="outline" onClick={() => void go()} className="h-10 w-full cursor-pointer gap-2">
        <svg aria-hidden viewBox="0 0 18 18">
          <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
          <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.72H.94v2.34A9 9 0 0 0 9 18Z" />
          <path fill="#FBBC05" d="M3.96 10.7A5.41 5.41 0 0 1 3.68 9c0-.59.1-1.16.28-1.7V4.96H.94A9 9 0 0 0 0 9c0 1.45.34 2.82.94 4.04l3.02-2.34Z" />
          <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.9 11.43 0 9 0A9 9 0 0 0 .94 4.96L3.96 7.3C4.67 5.16 6.66 3.58 9 3.58Z" />
        </svg>
        Continue with Google
      </Button>
    </>
  );
}
