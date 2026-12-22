// The frame around signing in, signing up and resetting a password. The logo
// sits where the app's top bar has it (components/TopBar.tsx), and leads there.
// The top offset is fixed, rather than each form centered, so the title stays
// put from one screen to the next, whatever their heights.
//
// These pages are static, so links to them prefetch them whole and open at
// once. Keep them so: what depends on the request, such as sending away someone
// already signed in, is proxy.ts's (lib/supabase/proxy.ts).

import Link from 'next/link';
import { FOCUS } from '@/components/auth/focus';
import Wordmark from '@/components/Wordmark';
import { cn } from '@/lib/utils';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-svh w-full flex-col items-center self-start px-6 pt-[min(24svh,15rem)] pb-12">
      <Link href="/" className={cn('absolute top-4 left-6 flex h-8 items-center rounded-md hover:opacity-80', FOCUS)}>
        <Wordmark />
      </Link>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
