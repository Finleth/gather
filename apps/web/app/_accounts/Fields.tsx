import { useId, useState, type Ref } from 'react';
import type { Profile } from './preview';

export function readProfile(data: FormData): Profile {
  return {
    firstName: String(data.get('firstName')).trim(),
    lastName: String(data.get('lastName')).trim(),
    phone: String(data.get('phone')).trim(),
  };
}

export function ProfileFields() {
  return <>
    <div className="auth-pair">
      <label>First name<input name="firstName" autoComplete="given-name" required pattern=".*\S.*" /></label>
      <label>Last name<input name="lastName" autoComplete="family-name" required pattern=".*\S.*" /></label>
    </div>
    <label>Email<input name="email" autoComplete="email" type="email" required /></label>
    <label>Phone (optional)<input name="phone" autoComplete="tel" type="tel" /></label>
  </>;
}

export function UsernameField({ ref }: { ref?: Ref<HTMLInputElement> }) {
  return <label>Username<input ref={ref} name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required pattern=".*\S.*" /></label>;
}

export function PasswordField({ label = 'Password', inputRef, login = false }: {
  label?: string;
  inputRef?: Ref<HTMLInputElement>;
  login?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return <div>
    <label htmlFor={id}>{label}</label>
    <div className="auth-secret">
      <input id={id} ref={inputRef} type={visible ? 'text' : 'password'} required
        minLength={login ? 1 : 8} autoComplete={login ? 'current-password' : 'new-password'} />
      <button type="button" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
        onClick={() => setVisible(!visible)}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M2 12Q12 -4 22 12Q12 28 2 12Z" /><circle cx="12" cy="12" r="3" />
          {visible && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </div>
  </div>;
}
