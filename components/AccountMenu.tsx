'use client';

// What the account pill's menu holds: the plan and how much of it is used,
// then signing out. The pill already shows the email and the sync state, so
// the menu repeats them only when there's more to say: an email the pill cuts
// off, or a sync state that isn't simply done or under way.

import { Menu } from '@base-ui/react/menu';
import { LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SyncStatus } from './syncStatus';
import type { Plan } from './useAccount';

/** 'loading' holds its place; 'unknown' couldn't be asked for, and is left out. */
export type PlanUsage = Plan | 'loading' | 'unknown';

export default function AccountMenu({ email, status, plan, leaving, onSignOut }: {
  /** null: the pill shows all of it. */
  email: string | null;
  status: SyncStatus | null;
  plan: PlanUsage;
  leaving: boolean;
  onSignOut: () => void;
}) {
  return (
    <>
      {/* Its bottom edge is the line above "Sign out"; with nothing to say, both go. */}
      <div className="-mx-1 mb-1 flex flex-col gap-2.5 border-b border-white/[0.07] px-3 pb-2.5 pt-1.5 text-xs text-muted-foreground empty:hidden">
        {email && <WholeEmail email={email} />}
        {plan !== 'unknown' && <Usage plan={plan === 'loading' ? null : plan} />}
        {status && !status.quiet && (
          <p className={cn('flex gap-1.5', status.tone)}>
            <status.Icon size={13} aria-hidden className="mt-px shrink-0" />{status.label}
          </p>
        )}
      </div>
      <Menu.Item disabled={leaving} onClick={onSignOut}
        className="flex h-8 cursor-pointer items-center gap-2 rounded px-2 outline-none data-[highlighted]:bg-white/[0.07]">
        <LogOut size={14} className="text-muted-foreground" /> Sign out
      </Menu.Item>
    </>
  );
}

/** The plan's name, blue if it's a paid one, and how many of its sheets are used. null: blank, the same size. */
function Usage({ plan }: { plan: Plan | null }) {
  const full = plan !== null && plan.sheet_count >= plan.max_sheets;
  const used = plan ? Math.min(plan.sheet_count / plan.max_sheets, 1) : 0;
  return (
    <div>
      <div className="flex h-5 items-baseline justify-between">
        {plan && (
          <>
            <span className={cn('text-[13px]', plan.rank > 0 ? 'font-medium text-primary' : 'text-foreground')}>
              {plan.plan[0].toUpperCase() + plan.plan.slice(1)} plan
            </span>
            <span className={cn('tabular-nums', full && 'text-amber-400')}>
              {plan.sheet_count.toLocaleString('en-US')} of {plan.max_sheets.toLocaleString('en-US')} sheets
            </span>
          </>
        )}
      </div>
      <div aria-hidden className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
        {/* One sheet of 2,000 still shows. */}
        <div className={cn('h-full rounded-full', full ? 'bg-amber-400' : 'bg-primary')}
          style={{ width: used > 0 ? `max(${used * 100}%, 4px)` : 0 }} />
      </div>
    </div>
  );
}

/** One too long for a line breaks before the @. */
function WholeEmail({ email }: { email: string }) {
  const at = Math.max(email.lastIndexOf('@'), 0);
  return <p className="[overflow-wrap:anywhere]">{email.slice(0, at)}<wbr />{email.slice(at)}</p>;
}
