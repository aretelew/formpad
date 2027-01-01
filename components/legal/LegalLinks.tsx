import Link from 'next/link';

/** The links to the legal pages, for whatever box they're in. */
export default function LegalLinks({ linkClassName }: { linkClassName: string }) {
  return (
    <>
      <Link href="/terms" className={linkClassName}>Terms</Link>
      <Link href="/privacy" className={linkClassName}>Privacy</Link>
    </>
  );
}
