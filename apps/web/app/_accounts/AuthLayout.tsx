import type { ReactNode } from 'react';
import Link from 'next/link';
import { Icon } from '../_components/Icon';
import { Landscape } from './Landscape';
import './accounts.css';

export function Brand() {
  return <div className="auth-brand">
    <span className="brand-mark"><Icon name="people" /></span>
    <span>gather<span className="brand-dot">.</span></span>
  </div>;
}

export function AuthLayout({ title, intro, children }: {
  title: string; intro?: ReactNode; children: ReactNode;
}) {
  return <main className="auth">
    <div className="auth-shell">
      <aside className="auth-art">
        <Landscape />
        <Brand />
        <p>Many hands.<br /><em>One body.</em></p>
      </aside>
      <section className="auth-content">
        <h1>{title}</h1>
        {intro && <p className="auth-intro">{intro}</p>}
        {children}
      </section>
    </div>
    <div className="auth-notice"><strong>Local preview</strong> · Use sample details only. Passwords are ignored and emails are simulated.</div>
  </main>;
}

export function BackToLogin() {
  return <p className="auth-foot"><Link href="/login">Back to sign in</Link></p>;
}
