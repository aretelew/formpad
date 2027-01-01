// The Privacy Policy. It says what the code does, so a change to what formpad
// stores, or to who handles it, changes this too, and the date with it. Google
// reads it to verify the name on its sign-in screen: "Google user data" answers
// each point it asks for (support.google.com/cloud/answer/13806988).

import type { Metadata } from 'next';
import ContactLink from '@/components/legal/ContactLink';
import LegalPage, { type LegalSection } from '@/components/legal/LegalPage';

export const metadata: Metadata = {
  title: 'Privacy Policy | formpad',
  description: 'What formpad collects, how it is used, who handles it, and how to have it deleted.',
};

const sections: LegalSection[] = [
  {
    id: 'overview',
    title: 'Scope and overview',
    content: (
      <>
        <p>
          This Privacy Policy explains how formpad (“formpad,” “we,” “us,” or “our”) handles personal information when
          you use the scientific calculator at formpad.io (the “Service”). formpad is an independent project run by an
          individual, not a company.
        </p>
        <p>
          You can use the calculator without an account. If you do, your sheets stay in your browser and are not sent to
          us. If you create an account, we store your sheets so they can follow you from one device to another.
        </p>
      </>
    ),
  },
  {
    id: 'information-we-collect',
    title: 'Information we collect',
    content: (
      <>
        <p>Depending on how you use the Service, we collect:</p>
        <ul>
          <li>
            <strong>Account information,</strong> if you create an account: your email address, your password if you set
            one, which is stored only as a hash, and records of when you signed in.
          </li>
          <li>
            <strong>Google sign-in information,</strong> if you sign in with Google. <a href="#google-user-data">Google
            user data</a> below describes what Google shares with formpad and how we handle it.
          </li>
          <li>
            <strong>Your sheets,</strong> if you are signed in: their names, the expressions you type in them, and when
            they were created, changed, or deleted.
          </li>
          <li>
            <strong>Technical information</strong> that your browser sends with each request, such as your IP address and
            browser type. Our hosting and database providers log it to run and protect the Service, and it may be kept with
            the record of each sign-in.
          </li>
          <li>
            <strong>Visit statistics,</strong> described in <a href="#how-we-use-information">How we use information</a>.
          </li>
          <li>
            <strong>Messages you send us,</strong> such as an email asking for help, along with your address.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'google-user-data',
    title: 'Google user data',
    content: (
      <>
        <p>
          This section applies if you sign in with Google. It describes what Google user data formpad accesses and how we
          use, share, protect, retain, and delete it.
        </p>
        <ul>
          <li>
            <strong>Data we access.</strong> formpad requests only Google’s basic sign-in information. Google shares your
            name, your email address and whether Google has verified it, the address of your Google profile photo, and
            your Google account identifier. formpad does not receive your Google password and does not request access to
            your Gmail, contacts, calendar, files, or any other data in your Google Account.
          </li>
          <li>
            <strong>How we use it.</strong> We use Google user data only to create your formpad account, sign you in, show
            you which account you are signed in to, and send you email about your account. Your name and profile photo
            address are stored with your account, but formpad does not display them.
          </li>
          <li>
            <strong>How we share it.</strong> We do not sell Google user data or share it with advertisers, data brokers,
            or information resellers. We disclose it only to the providers that process it on our behalf, namely
            Supabase, which stores it, and Resend, which delivers email to your address, and for the legal, safety, and
            business reasons described in <a href="#sharing">How information is disclosed</a>.
          </li>
          <li>
            <strong>How we protect it.</strong> Google user data travels over encrypted HTTPS connections and is stored in
            Supabase, which encrypts stored data. Only the people who operate formpad have administrative access to it.
          </li>
          <li>
            <strong>Retention and deletion.</strong> We keep Google user data for as long as your account exists. To have
            your account and the information Google shared deleted, email <ContactLink />. Copies can remain in backups for a
            limited time. You can also remove formpad’s access from
            the <a href="https://myaccount.google.com/connections" rel="noopener noreferrer">Third-party apps &amp;
            services</a> page of your Google Account. That ends Google sign-in but does not delete the data formpad already
            holds.
          </li>
          <li>
            <strong>Limited Use.</strong> formpad’s use and transfer of information received from Google APIs adheres to
            the <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer">Google
            API Services User Data Policy</a>, including the Limited Use requirements. We do not use Google user data for
            advertising, sell it, use it to determine creditworthiness or for lending, or use it to develop, improve, or
            train artificial intelligence or machine learning models.
          </li>
          <li>
            <strong>Changes.</strong> If we change how we use Google user data, we will update this section and notify you
            before the change takes effect.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'how-we-use-information',
    title: 'How we use information',
    content: (
      <>
        <p>We use information to:</p>
        <ul>
          <li>Create your account, sign you in, and send the codes that confirm your email address or reset your password.</li>
          <li>Save your sheets and keep them the same on every device you sign in on.</li>
          <li>Operate, secure, fix, and improve the Service.</li>
          <li>Answer your messages.</li>
          <li>Prevent misuse and comply with the law.</li>
        </ul>
        <p>
          formpad uses Vercel Web Analytics to count visits. For each page view, Vercel receives the page address, the
          referring site, an approximate location, and the device, operating system, and browser type. It tells visits
          apart by a hash of the request that Vercel discards after 24 hours, not by a cookie. It does not receive your
          sheets, your name, or your email address.
        </p>
        <p>
          We do not show advertising, sell personal information, or use it for cross-context behavioral advertising.
        </p>
      </>
    ),
  },
  {
    id: 'sharing',
    title: 'How information is disclosed',
    content: (
      <>
        <p>Your sheets are private to your account. We disclose information only in these circumstances:</p>
        <ul>
          <li>
            <strong>Service providers.</strong> Supabase provides our database and sign-in, Vercel hosts the site and
            counts visits, and Resend delivers the email we send. Cloudflare receives email sent to us and forwards it to
            Gmail, Google’s email service, where we read and keep it. They process information to provide those services
            to us.
          </li>
          <li>
            <strong>Legal and safety reasons.</strong> We may disclose information if reasonably necessary to comply with
            the law, protect rights and safety, or investigate misuse.
          </li>
          <li>
            <strong>Business changes.</strong> Information may be transferred as part of a merger, acquisition, or sale of
            assets, subject to applicable law.
          </li>
          <li><strong>At your direction,</strong> when you ask us to.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'cookies-and-storage',
    title: 'Cookies and local storage',
    content: (
      <>
        <p>
          formpad uses cookies only to sign you in and keep you signed in. It does not use advertising or tracking cookies.
        </p>
        <p>
          Your browser’s local storage holds your sheets, their latest results, settings such as the theme, and, if you are
          signed in, your account’s identifier and plan. Signing out removes your account’s sheets from that browser. If
          your session ran out and someone else then signed in there, your sheets are set aside in that browser until you
          sign in again; clearing the browser’s data for formpad.io removes them. If you do not have an account, clearing that
          data deletes your sheets, and we cannot recover them.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: 'Retention and deletion',
    content: (
      <>
        <p>
          We keep your account and your sheets for as long as your account exists. When you delete a sheet saved to your
          account, it goes to the trash, and its name and contents are erased about 30 days later. An empty record of it, with its
          identifier and dates, stays while your account exists, so your other devices know it was deleted.
        </p>
        <p>
          To delete your account, email <ContactLink /> from the address you signed up with. We will delete your account and the
          sheets saved to it. Copies can remain in backups for a limited time, and we may keep what the law requires.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'Security',
    content: (
      <p>
        Information travels over encrypted connections, and database access rules limit each account to its own sheets. No
        method of storage or transmission is completely secure, so we cannot guarantee absolute security.
      </p>
    ),
  },
  {
    id: 'your-choices',
    title: 'Your choices and privacy rights',
    content: (
      <>
        <p>
          You can use the calculator without an account, and rename or delete your sheets at any time. Depending on where
          you live, you may have the right to access, correct, delete, or receive a copy of your personal information, or to
          object to how it is used.
        </p>
        <p>
          To make a request, email <ContactLink />. We may need to confirm that the account is yours. We will not treat you
          differently for exercising your rights.
        </p>
      </>
    ),
  },
  {
    id: 'age-and-international',
    title: 'Age and international use',
    content: (
      <>
        <p>
          Accounts are not intended for children under 13, and we do not knowingly collect personal information from them.
          If you believe a child under 13 has created an account, email <ContactLink /> and we will delete it.
        </p>
        <p>
          Our database is in the United States. If you use formpad from another country, your information will be processed
          in the United States and wherever our service providers operate.
        </p>
      </>
    ),
  },
  {
    id: 'changes-and-contact',
    title: 'Changes and contact',
    content: (
      <>
        <p>
          We may update this policy as the Service changes. We will post the new version here with a new effective date, and
          give notice of significant changes before they take effect.
        </p>
        <p>Questions about this policy or your information? Email <ContactLink />.</p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" effective="2027-01-01" sections={sections} />;
}
