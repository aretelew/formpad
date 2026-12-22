import type { Metadata } from 'next';
import EmailCodeForm from '@/components/auth/EmailCodeForm';
import { leaveIfSignedIn } from '@/lib/supabase/leaveIfSignedIn';

export const metadata: Metadata = {
  title: 'Reset password | formpad',
  description: 'Choose a new password for your formpad account.',
};

export default async function ResetPasswordPage() {
  await leaveIfSignedIn();
  return <EmailCodeForm purpose="reset" />;
}
