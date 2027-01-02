const CONTACT_EMAIL = 'hello@formpad.io';

/** Where people write to formpad. */
export default function ContactLink() {
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}
