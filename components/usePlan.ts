'use client';

// The plan and its usage, as the account menu shows them: what was last known
// is there at once, and a newer answer replaces it in place. It is asked for
// once the account appears, then again as the menu is about to open. The last
// answer is kept in localStorage, so a reload has it too, until signing out.
//
// For showing only. What a plan allows is the server's to say (docs/database.md).

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';
import { usePreference } from './usePreference';

export type Plan = Database['public']['Functions']['my_plan']['Returns'][number];

/** The account's plan and how much of it is used (docs/database.md, my_plan). null: couldn't ask. */
export async function loadPlan(): Promise<Plan | null> {
  const { data } = await createClient().rpc('my_plan');
  return data?.[0] ?? null;
}

export type ShownPlan = Pick<Plan, 'plan' | 'rank' | 'max_sheets' | 'sheet_count'>;

/** 'loading': never known, on its way. 'unknown': never known, and couldn't be asked for. */
export type PlanUsage = ShownPlan | 'loading' | 'unknown';

type Saved = { userId: string; plan: ShownPlan };

const SAVED_KEY = 'formpad.plan';
/** Not asked for again this soon: pointing at the pill, then opening it, is one request. */
const FRESH_MS = 10_000;

function parseSaved(v: unknown): Saved | null {
  const { userId, plan } = (v ?? {}) as Partial<Saved>;
  const valid = typeof userId === 'string' && typeof plan?.plan === 'string' && plan.plan !== ''
    && [plan.rank, plan.max_sheets, plan.sheet_count].every(Number.isFinite);
  return valid ? { userId, plan: plan! } : null;
}

export function usePlan(userId: string) {
  const [saved, setSaved] = usePreference<Saved | null>(SAVED_KEY, parseSaved, null);
  const [failed, setFailed] = useState(false);
  const askedAt = useRef(-Infinity);
  const signedOut = useRef(false);

  /** Asks for the plan in the background, unless that was just done. */
  const refresh = useCallback(async () => {
    if (performance.now() - askedAt.current < FRESH_MS) return;
    askedAt.current = performance.now();
    const next = await loadPlan();
    if (signedOut.current) return;
    setFailed(next === null);
    if (!next) {
      // What was last known stays, and the next chance asks again.
      askedAt.current = -Infinity;
      return;
    }
    const { plan, rank, max_sheets, sheet_count } = next;
    setSaved({ userId, plan: { plan, rank, max_sheets, sheet_count } });
  }, [userId, setSaved]);

  /** Signed out: nothing of the account's stays on the device, a late answer included. */
  const forget = useCallback(() => {
    signedOut.current = true;
    setSaved(null);
  }, [setSaved]);

  useEffect(() => { void refresh(); }, [refresh]);

  const plan: PlanUsage = saved?.userId === userId ? saved.plan : failed ? 'unknown' : 'loading';
  return { plan, refresh, forget };
}
