import Link from 'next/link';
import { AuthLayout } from '../_accounts/AuthLayout';
import { RegistrationForm } from '../_accounts/RegistrationForm';

export const metadata = { title: 'Join Gather | Gather' };

export default function Join() {
  return <AuthLayout title="Join Gather">
    <RegistrationForm />
    <p className="auth-foot">Already have an account? <Link href="/login">Sign in</Link></p>
  </AuthLayout>;
}
