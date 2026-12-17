import { AuthLayout } from '../_accounts/AuthLayout';
import { SignInForm } from '../_accounts/SignInForm';

export default function Login() {
  return <AuthLayout title="Welcome back" intro="Sign in to your team’s workspace.">
    <SignInForm />
  </AuthLayout>;
}
