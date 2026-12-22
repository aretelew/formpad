import type { Metadata } from 'next';
import EmailCodeForm from '@/components/auth/EmailCodeForm';

export const metadata: Metadata = {
  title: 'Reset password | formpad',
  description: 'Choose a new password for your formpad account.',
};

export default function ResetPasswordPage() {
  return <EmailCodeForm purpose="reset" />;
}
