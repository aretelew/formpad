// What formpad is and why it has accounts, in the empty space of a first visit's
// sheet, until something is typed. Google asks the home page to say both before
// it shows formpad's name on its sign-in screen, so it's in the page the server
// sends. Where it sits, and when it's left out: "What the app is", app/globals.css.

import Link from 'next/link';

export default function About() {
  return (
    <div className="about">
      <p className="max-w-md text-sm leading-6 text-pretty text-muted-foreground">
        formpad is a scientific calculator for fractions, roots, derivatives, matrices and complex numbers, with exact or
        decimal answers. You can use it without an account. Signing in, with email or Google, saves your sheets to your
        account so you can open them on any device.{' '}
        <Link href="/privacy" className="pointer-events-auto rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Privacy Policy</Link>
      </p>
    </div>
  );
}
