'use client';

// The account, at the foot of the sidebar: one slightly rounded pill. Signed
// out it reads "Sign in" (SignIn.tsx); signed in it shows who you are and whether the sheets are saved to the
// account, and opens a menu (AccountMenu.tsx) with the plan's usage and signing out. Signing
// out clears the account's sheets from this device, so it warns first if any
// of them exist only here (lib/sync/account.ts).

import { useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import { ChevronsUpDown, CloudAlert, CloudCheck, CloudOff, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import AccountMenu, { type SyncStatus } from './AccountMenu';
import QuestionDialog, { Answer } from './QuestionDialog';
import { signOut, useSyncState, type SyncState } from './sheetSync';
import SignIn from './SignIn';
import { toast } from './Toast';
import { loadPlan, useAccount, type Plan } from './useAccount';
import { useCutOff } from './useCutOff';

const PILL = 'flex h-10 w-full items-center gap-2.5 rounded-md border border-sidebar-border px-2.5 text-left cursor-pointer hover:bg-secondary data-[popup-open]:bg-secondary';
// A long email fades out before the icons, as the sheets' titles do in the list above.
const FADE = '[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]';

export default function AccountPill() {
  const account = useAccount();
  if (account.status === 'unavailable') return null;

  return (
    <div className="mt-auto shrink-0 border-t border-sidebar-border p-2.5">
      {account.status === 'loading' ? (
        // Its place while the session is read, so the list above doesn't shift.
        <div aria-hidden className={cn(PILL, 'pointer-events-none')} />
      ) : account.status === 'signed-out' ? (
        <SignIn className={PILL} />
      ) : (
        <SignedIn email={account.user.email ?? 'Signed in'} />
      )}
    </div>
  );
}

/** The sync state in a few words, for the pill's icon and the menu. null: nothing to say. */
function describeSync(sync: SyncState): SyncStatus | null {
  const unsaved = sync.waiting + sync.notSaved.size;
  const count = (n: number) => `${n} ${n === 1 ? 'sheet' : 'sheets'} not saved`;
  if (sync.phase === 'off') return null;
  if (sync.phase === 'auth') return { label: 'Sign in again to sync', Icon: CloudAlert, tone: 'text-amber-400' };
  if (!sync.online || sync.phase === 'offline') {
    return { label: unsaved > 0 ? `Offline · ${count(unsaved)}` : 'Offline', Icon: CloudOff, tone: 'text-muted-foreground' };
  }
  if (sync.phase === 'error') return { label: 'Sync isn’t working. It will try again.', Icon: CloudAlert, tone: 'text-amber-400' };
  if (sync.notSaved.size > 0) return { label: count(sync.notSaved.size), Icon: CloudAlert, tone: 'text-amber-400' };
  if (sync.phase === 'syncing' || sync.waiting > 0) return { label: 'Syncing…', Icon: RefreshCw, tone: 'text-muted-foreground', spin: sync.phase === 'syncing', quiet: true };
  return { label: 'Synced', Icon: CloudCheck, tone: 'text-muted-foreground', quiet: true };
}

function SignedIn({ email }: { email: string }) {
  const sync = useSyncState();
  const status = describeSync(sync);
  const emailText = useCutOff<HTMLSpanElement>(email);
  const [plan, setPlan] = useState<Plan | null | undefined>();
  /** How many sheets signing out would lose, while the warning is up. */
  const [unsaved, setUnsaved] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);

  async function leave(evenIfUnsaved: boolean) {
    setLeaving(true);
    const result = await signOut(evenIfUnsaved);
    setLeaving(false);
    setUnsaved(result.status === 'unsaved' ? result.count : null);
    if (result.status === 'failed') toast(`Couldn’t sign out: ${result.message}`);
  }

  return (
    <>
      <Menu.Root onOpenChange={(open) => { if (open) void loadPlan().then((next) => setPlan((was) => next ?? was ?? null)); }}>
        <Menu.Trigger className={PILL}>
          <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded bg-primary/15 text-xs font-medium uppercase text-primary">
            {email[0]}
          </span>
          <span ref={emailText.ref} className={cn('min-w-0 flex-1 overflow-hidden whitespace-nowrap', emailText.cutOff && FADE)}>{email}</span>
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
              <AccountMenu email={emailText.cutOff ? email : null} status={status} plan={plan}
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
