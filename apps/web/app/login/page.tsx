import { AuthLayout } from '../_accounts/AuthLayout';
import { SignInForm } from '../_accounts/SignInForm';

export const metadata = { title: 'Sign in | Gather' };

export default function Login() {
  return <AuthLayout title="Welcome back" pageTitle="Sign in" intro="Sign in to your team’s workspace.">
    <SignInForm />
  </AuthLayout>;
}
