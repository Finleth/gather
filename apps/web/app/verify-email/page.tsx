import { notFound } from 'next/navigation';
import { serverAccounts } from '../_accounts/mode';
import VerifyEmail from './VerifyEmail';

export default function VerifyEmailPage() {
  if (!serverAccounts) notFound();
  return <VerifyEmail />;
}
