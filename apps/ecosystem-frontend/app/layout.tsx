import './globals.css';
import Nav from '../components/Nav';

export const metadata = { title: 'Crater SDA Portal' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>Crater SDA Church Portal</header>
        <main><Nav />{children}</main>
        <footer><a href="/privacy">Privacy</a><br />Powered and Maintained by Doane BrightPath Digital</footer>
      </body>
    </html>
  );
}
