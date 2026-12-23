import ButtonFeedback from '../components/ButtonFeedback';
import './globals.css';
import './governance.css';
import './shell.css';
import Shell from '../components/Shell';
import Providers from '../components/Providers';

export const metadata = {
  title: 'Crater Connect',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: { capable: true, title: 'Crater Connect', statusBarStyle: 'default' as const },
};
export const viewport = { themeColor: '#0b1b2b', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      <ButtonFeedback /></body>
    </html>
  );
}
