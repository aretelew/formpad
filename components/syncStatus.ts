// The sync state as the account pill and its menu show it.

import { CloudAlert, CloudCheck, CloudOff, RefreshCw, type LucideIcon } from 'lucide-react';
import type { SyncState } from './sheetSync';

export type SyncStatus = {
  label: string;
  Icon: LucideIcon;
  tone: string;
  spin?: boolean;
  /** All is well: the pill's icon says enough, and the menu leaves it out. */
  quiet?: boolean;
};

/** The sync state in a few words. null: nothing to say. */
export function describeSync(sync: SyncState): SyncStatus | null {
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
