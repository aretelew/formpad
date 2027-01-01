import Link from 'next/link';
import { TEXT_LINK } from './parts';

/** Under both forms: signing in with Google can create an account too. The
 *  pages open in a new tab, to keep what's typed in the form. */
export default function ConsentNotice() {
  return (
    <p className="mt-5 text-center text-xs text-balance text-muted-foreground">
      By continuing, you agree to our{' '}
      <Link href="/terms" target="_blank" className={TEXT_LINK}>Terms of Service<span className="sr-only"> (opens in a new tab)</span></Link>{' '}
      and{' '}
      <Link href="/privacy" target="_blank" className={TEXT_LINK}>Privacy Policy<span className="sr-only"> (opens in a new tab)</span></Link>.
    </p>
  );
}
