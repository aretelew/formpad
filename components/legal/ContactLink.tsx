const CONTACT_EMAIL = 'hello@formpad.io';

/** Where people write to formpad. */
export default function ContactLink({ className }: { className?: string }) {
  return <a href={`mailto:${CONTACT_EMAIL}`} className={className}>{CONTACT_EMAIL}</a>;
}
