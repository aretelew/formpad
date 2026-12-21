// The sync engine's transport (lib/sync/engine.ts) over Supabase: the two RPCs
// of docs/database.md, and the engine's three kinds of failure told apart.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from './database.types';
import { SyncError, type SyncTransport } from '../sync/engine';
import type { PushResult, ServerSheet } from '../sync/protocol';

type Answer<T> = { data: T | null; error: { message: string; code?: string } | null; status: number };

// 401: the token is missing, expired or invalid (PostgREST's PGRST301 to 303).
const isAuthFailure = (a: Answer<unknown>) => a.error !== null && (a.status === 401 || /^PGRST30[123]$/.test(a.error.code ?? ''));

function failure(a: Answer<unknown>): SyncError {
  const message = a.error?.message ?? `HTTP ${a.status}`;
  // 28000: push_sheets itself says who is asking may not sync (not signed in, or anonymous).
  if (a.error?.code === '28000') return new SyncError('auth', message);
  // 0: the request never got an answer. The rest: the server is busy or briefly broken.
  if (a.status === 0 || a.status === 408 || a.status === 429 || a.status >= 500) return new SyncError('offline', message);
  return new SyncError('fatal', `${message} (${a.error?.code || a.status})`);
}

export function createSupabaseTransport(supabase: SupabaseClient<Database>): SyncTransport {
  /** Runs a request; on an auth failure refreshes the session once and tries again. */
  async function call<T>(run: () => PromiseLike<Answer<T>>): Promise<T> {
    let answer = await run();
    if (isAuthFailure(answer)) {
      const { error } = await supabase.auth.refreshSession();
      // No answer, or the auth server is struggling: the session may be fine. Refused: it is gone.
      if (error) throw new SyncError(!error.status || error.status === 429 || error.status >= 500 ? 'offline' : 'auth', error.message);
      answer = await run();
      if (isAuthFailure(answer)) throw new SyncError('auth', answer.error?.message ?? 'not signed in');
    }
    if (answer.error || answer.data === null) throw failure(answer);
    return answer.data;
  }

  return {
    pull: (since, limit) => call<ServerSheet[]>(() => supabase.rpc('pull_sheets', { p_since: since, p_limit: limit })),
    // The generated type says `error` and `sheet` are never null; they are, for some statuses.
    push: (changes) => call<PushResult[]>(async () => {
      const { data, error, status } = await supabase.rpc('push_sheets', { p_changes: changes as unknown as Json });
      return { data: data as PushResult[] | null, error, status };
    }),
  };
}
