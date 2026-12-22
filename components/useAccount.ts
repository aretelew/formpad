'use client';

// Who is signed in, kept current by Supabase's auth events. Signing in is
// optional: everything works signed out, and without Supabase configured
// (no .env.local) the account is simply 'unavailable'.

import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { supabaseEnv } from '@/lib/supabase/env';

export type Account =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: User };

export function useAccount(): Account {
  const [account, setAccount] = useState<Account>({ status: 'loading' });

  useEffect(() => {
    if (!supabaseEnv()) {
      setAccount({ status: 'unavailable' });
      return;
    }
    const supabase = createClient();
    // INITIAL_SESSION fires first with the stored session (or none), then every change.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccount(session ? { status: 'signed-in', user: session.user } : { status: 'signed-out' });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return account;
}
