'use client';

// What the account pill's menu holds: the plan and how much of it is used,
// then signing out. The pill already shows the email and the sync state, so
// the menu repeats them only when there's more to say: an email the pill cuts
// off, or a sync state that isn't simply done or under way.

import { Menu } from '@base-ui/react/menu';
import { LogOut, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Plan } from './useAccount';

export type SyncStatus = {
  label: string;
  Icon: LucideIcon;
  tone: string;
  spin?: boolean;
  /** The pill's icon says enough. */
  quiet?: boolean;
};

export default function AccountMenu({ email, status, plan, leaving, onSignOut }: {
  /** null: the pill shows all of it. */
  email: string | null;
  status: SyncStatus | null;
  /** undefined: still loading, so its place is held. null: couldn't ask. */
  plan: Plan | null | undefined;
  leaving: boolean;
  onSignOut: () => void;
}) {
  const news = status && !status.quiet ? status : null;
  return (
    <>
      {(email || news || plan !== null) && (
        <>
          <div className="flex flex-col gap-2.5 px-2 pb-2.5 pt-1.5 text-xs text-muted-foreground">
            {email && <WholeEmail email={email} />}
            {plan !== null && <Usage plan={plan} />}
            {news && (
              <p className={cn('flex gap-1.5', news.tone)}>
                <news.Icon size={13} aria-hidden className="mt-px shrink-0" />{news.label}
              </p>
            )}
          </div>
          <div className="-mx-1 mb-1 h-px bg-white/[0.07]" />
        </>
      )}
      <Menu.Item disabled={leaving} onClick={onSignOut}
        className="flex h-8 cursor-pointer items-center gap-2 rounded px-2 outline-none data-[highlighted]:bg-white/[0.07]">
        <LogOut size={14} className="text-muted-foreground" /> Sign out
      </Menu.Item>
    </>
  );
}

/** The plan's name, blue if it's a paid one, and how many of its sheets are used. */
function Usage({ plan }: { plan: Plan | undefined }) {
  const full = plan !== undefined && plan.sheet_count >= plan.max_sheets;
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
