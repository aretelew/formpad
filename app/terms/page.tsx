// The Terms of Service. Like the Privacy Policy (app/privacy), they describe the
// app as it is: paid plans or shared sheets, once there are any, need words here.

import type { Metadata } from 'next';
import Link from 'next/link';
import ContactLink from '@/components/legal/ContactLink';
import LegalPage, { type LegalSection } from '@/components/legal/LegalPage';

export const metadata: Metadata = {
  title: 'Terms of Service | formpad',
  description: 'The terms for using formpad.',
};

const sections: LegalSection[] = [
  {
    id: 'acceptance',
    title: 'Acceptance of these Terms',
    content: (
      <>
        <p>
          These Terms of Service (the “Terms”) are an agreement between you and formpad (“formpad,” “we,” “us,” or “our”)
          about your use of the scientific calculator at formpad.io (the “Service”). By using the Service, you agree to
          these Terms. Our <Link href="/privacy">Privacy Policy</Link> explains how we handle your information. If you do
          not agree to these Terms, do not use the Service.
        </p>
        <p>
          formpad is an independent project run by an individual, not a company. You can reach us at <ContactLink />.
        </p>
      </>
    ),
  },
  {
    id: 'accounts',
    title: 'Accounts',
    content: (
      <>
        <p>
          You can use the calculator without an account. To create one, you must be at least 13 years old. If you are
          under the age at which you can enter a binding agreement where you live, a parent or guardian must agree to these
          Terms for you.
        </p>
        <p>
          Use an email address that is yours, keep your password to yourself, and email <ContactLink /> promptly if you believe
          someone else has used your account. You are responsible for what is done with your account.
        </p>
      </>
    ),
  },
  {
    id: 'results',
    title: 'Calculator results',
    content: (
      <p>
        formpad can make mistakes, and results can be rounded or depend on settings such as degrees or radians. Check any
        result you rely on. Do not use formpad as the only check where an error could cause injury, loss, or damage, such as
        in medical, engineering, or financial work.
      </p>
    ),
  },
  {
    id: 'your-sheets',
    title: 'Your sheets',
    content: (
      <>
        <p>
          Your sheets are yours. You allow us to store, copy, and transmit them only as needed to provide, secure, and
          support the Service, such as saving them to your account and showing them on your other devices.
        </p>
        <p>
          Sheets you make without an account exist only in your browser, and we cannot recover them. An account can hold a
          limited number of sheets, and each sheet has a size limit. Keep your own copy of anything you cannot afford to lose.
        </p>
      </>
    ),
  },
  {
    id: 'acceptable-use',
    title: 'Acceptable use',
    content: (
      <>
        <p>You agree not to:</p>
        <ul>
          <li>Use the Service unlawfully or to harm others.</li>
          <li>Access another person’s account or data, or try to get around security or usage limits.</li>
          <li>Disrupt the Service, introduce malicious code, or burden it with automated requests.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'intellectual-property',
    title: 'The Service and its software',
    content: (
      <p>
        We or our licensors own the Service, including its design, name, and logo. You may use it for its intended purpose
        under these Terms. The Service includes open-source software, which is covered by its own licenses. Nothing in these
        Terms limits your rights under those licenses.
      </p>
    ),
  },
  {
    id: 'changes-and-ending',
    title: 'Changes to the Service and ending use',
    content: (
      <>
        <p>
          We may change, suspend, or stop the Service or any part of it. You can stop using it at any time, and ask us to
          delete your account by emailing <ContactLink />.
        </p>
        <p>
          We may suspend or close an account that breaks these Terms, puts the Service or other people at risk, or must be
          closed by law. Where practical, we will tell you first.
        </p>
      </>
    ),
  },
  {
    id: 'disclaimers',
    title: 'Disclaimers',
    content: (
      <p>
        To the extent the law allows, the Service is provided “as is” and “as available,” without warranties of any kind,
        whether express or implied, including warranties of merchantability, fitness for a particular purpose, accuracy, and
        non-infringement. We do not promise that the Service will be uninterrupted, free of errors, or that data will never
        be lost.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'Limitation of liability',
    content: (
      <p>
        To the extent the law allows, formpad and the people who operate it are not liable for indirect, incidental, special,
        consequential, or punitive damages, or for lost data, profits, or opportunities, arising from your use of the
        Service. Some places do not allow these limits, so they may not all apply to you. Nothing in these Terms limits
        liability that cannot be limited by law.
      </p>
    ),
  },
  {
    id: 'governing-law',
    title: 'Governing law',
    content: (
      <p>
        The laws of the State of Illinois, in the United States, govern these Terms, without regard to its rules on conflicts
        of law. If you live somewhere whose consumer protection laws apply to you regardless, you keep those protections.
      </p>
    ),
  },
  {
    id: 'terms-changes-and-contact',
    title: 'Changes to these Terms and contact',
    content: (
      <>
        <p>
          We may update these Terms. We will post the new version here with a new effective date, and give notice of
          significant changes before they take effect. If you keep using the Service after that, you accept the new Terms.
        </p>
        <p>
          If part of these Terms cannot be enforced, the rest still applies. Questions? Email <ContactLink />.
        </p>
      </>
    ),
  },
];

export default function TermsPage() {
  return <LegalPage title="Terms of Service" effective="2026-12-31" sections={sections} />;
}
