import { notFound } from 'next/navigation';
import { serverAccounts } from '../_accounts/mode';
import VerifyEmail from './VerifyEmail';

export const metadata = { title: 'Verify email | Gather' };

export default function VerifyEmailPage() {
  if (!serverAccounts) notFound();
  return <VerifyEmail />;
}
