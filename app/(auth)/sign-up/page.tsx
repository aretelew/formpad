import type { Metadata } from 'next';
import ConsentNotice from '@/components/auth/ConsentNotice';
import EmailCodeForm from '@/components/auth/EmailCodeForm';

export const metadata: Metadata = {
  title: 'Create account | formpad',
  description: 'Create a formpad account to keep your sheets on every device.',
};

export default function SignUpPage() {
  return <><EmailCodeForm purpose="sign-up" /><ConsentNotice /></>;
}
