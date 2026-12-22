import type { Metadata } from 'next';
import EmailCodeForm from '@/components/auth/EmailCodeForm';
import { leaveIfSignedIn } from '@/lib/supabase/leaveIfSignedIn';

export const metadata: Metadata = {
  title: 'Create account | formpad',
  description: 'Create a formpad account to keep your sheets on every device.',
};

export default async function SignUpPage() {
  await leaveIfSignedIn();
  return <EmailCodeForm purpose="sign-up" />;
}
