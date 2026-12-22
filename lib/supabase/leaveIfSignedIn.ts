import { redirect } from 'next/navigation';
import { supabaseEnv } from './env';
import { createClient } from './server';

/** For the pages about signing in: goes to the app if someone already is
 *  signed in, or if Supabase isn't configured and nobody can be. */
export async function leaveIfSignedIn(): Promise<void> {
  if (!supabaseEnv()) redirect('/');
  const { data } = await (await createClient()).auth.getClaims();
  if (data) redirect('/');
}
