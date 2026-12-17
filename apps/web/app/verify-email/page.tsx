import { notFound } from 'next/navigation';
import VerifyEmail from './VerifyEmail';

export default function VerifyEmailPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <VerifyEmail />;
}
