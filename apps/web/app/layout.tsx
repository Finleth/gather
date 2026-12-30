import type { Metadata, Viewport } from 'next';
import { InstallProvider } from './_pwa/Install';
import './globals.css';

export const metadata: Metadata = {
  title: 'Overview | Gather',
  description: 'Coordinate people, roles, and events across teams.',
  appleWebApp: { capable: true, title: 'Gather', statusBarStyle: 'default' },
  icons: { apple: { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' } },
};

export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#456750',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><InstallProvider>{children}</InstallProvider></body>
    </html>
  );
}
