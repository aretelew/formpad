'use client';

// The account, at the foot of the sidebar: one slightly rounded pill. Signed
// out it reads "Sign in" and leads to that page (app/(auth)/sign-in); signed in it
// shows who you are and whether the sheets are saved to the account, and opens
// a menu (AccountMenu.tsx) with the plan's usage and signing out. Signing out
// clears the account's sheets from this device, so it warns first if any of them
// exist only here (lib/sync/account.ts).

import { useState } from 'react';
import Link from 'next/link';
import { Menu } from '@base-ui/react/menu';
import { ChevronsUpDown, LogIn } from 'lucide-react';
import { cn } from '@/lib/utils';
import AccountMenu from './AccountMenu';
import QuestionDialog, { Answer } from './QuestionDialog';
import { signOut, useSyncState } from './sheetSync';
import { describeSync } from './syncStatus';
import { toast } from './Toast';
import { useAccount } from './useAccount';
import { FADE_OUT, useCutOff } from './useCutOff';
import { usePlan } from './usePlan';

const PILL = 'flex h-10 w-full items-center gap-2.5 rounded-md border border-sidebar-border px-2.5 text-left cursor-pointer hover:bg-secondary data-[popup-open]:bg-secondary';

export default function AccountPill() {
  const account = useAccount();
  if (account.status === 'unavailable') return null;

  return (
    <div className="mt-auto shrink-0 border-t border-sidebar-border p-2.5">
      {account.status === 'loading' ? (
        // Its place while the session is read, so the list above doesn't shift.
        <div aria-hidden className={cn(PILL, 'pointer-events-none')} />
      ) : account.status === 'signed-out' ? (
        <Link href="/sign-in" className={PILL}>
          <LogIn size={15} className="shrink-0 text-muted-foreground" />
          <span className="flex-1">Sign in</span>
        </Link>
      ) : (
        // Keyed: nothing of one account's, such as its plan, carries over to another.
        <SignedIn key={account.user.id} userId={account.user.id} email={account.user.email ?? 'Signed in'} />
      )}
    </div>
  );
}

function SignedIn({ userId, email }: { userId: string; email: string }) {
  const sync = useSyncState();
  const status = describeSync(sync);
  const emailText = useCutOff<HTMLSpanElement>(email);
  const { plan, refresh: refreshPlan, forget: forgetPlan } = usePlan(userId);
  /** How many sheets signing out would lose, while the warning is up. */
  const [unsaved, setUnsaved] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);

  async function leave(evenIfUnsaved: boolean) {
    setLeaving(true);
    const result = await signOut(evenIfUnsaved);
    setLeaving(false);
    if (result.status === 'done') forgetPlan();
    setUnsaved(result.status === 'unsaved' ? result.count : null);
    if (result.status === 'failed') toast(`Couldn’t sign out: ${result.message}`);
  }

  return (
    <>
      <Menu.Root onOpenChange={(open) => { if (open) void refreshPlan(); }}>
        {/* Pointing at it or tabbing to it: the menu is likely next, so get a head start. */}
        <Menu.Trigger className={PILL} onPointerEnter={() => void refreshPlan()} onFocus={() => void refreshPlan()}>
          <span ref={emailText.ref} title={emailText.cutOff ? email : undefined} className={cn('min-w-0 flex-1 overflow-hidden whitespace-nowrap', emailText.cutOff && FADE_OUT)}>{email}</span>
          {status && (
            <span role="img" aria-label={status.label} title={status.label} className={cn('shrink-0', status.tone)}>
              <status.Icon size={14} className={cn(status.spin && 'animate-spin motion-reduce:animate-none')} />
            </span>
          )}
          <ChevronsUpDown size={14} className="shrink-0 text-muted-foreground" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="top" align="start" sideOffset={6} className="z-40">
            <Menu.Popup className="w-[var(--anchor-width)] rounded-md border border-white/10 bg-[#1f1f23] p-1 text-sm shadow-xl outline-none">
              <AccountMenu status={status} plan={plan}
                leaving={leaving} onSignOut={() => void leave(false)} />
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>

      <QuestionDialog open={unsaved !== null} onCancel={() => { if (!leaving) setUnsaved(null); }}
        title={`${unsaved === 1 ? '1 sheet hasn’t' : `${unsaved} sheets haven’t`} been saved to your account`}
        actions={<>
          <Answer disabled={leaving} onClick={() => setUnsaved(null)}>Cancel</Answer>
          <Answer tone="destructive" disabled={leaving} onClick={() => void leave(true)}>{leaving ? 'Signing out…' : 'Sign out anyway'}</Answer>
        </>}>
        Signing out removes your account’s sheets from this device. Changes that haven’t been saved to the account will be lost.
      </QuestionDialog>
    </>
  );
}
