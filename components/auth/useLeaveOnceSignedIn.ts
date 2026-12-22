import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAccount } from '../useAccount';

/** Goes to the app once someone is signed in, here or in another tab. (Someone
 *  already signed in never sees the page: lib/supabase/leaveIfSignedIn.ts.) */
export function useLeaveOnceSignedIn() {
  const router = useRouter();
  const signedIn = useAccount().status === 'signed-in';
  useEffect(() => { if (signedIn) router.replace('/'); }, [signedIn, router]);
}
