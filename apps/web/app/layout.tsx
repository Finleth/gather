import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Gather — Team Scheduler',
  description: 'Coordinate people, roles, and events across teams.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
