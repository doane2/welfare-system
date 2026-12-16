import './globals.css';

export const metadata = { title: 'Crater SDA Portal' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>Crater SDA Church Portal</header>
        <main><nav><a href="/clerk/prayer-cells">Prayer cells</a> · <a href="/clerk/members">Members</a> · <a href="/login">Sign in again</a></nav>{children}</main>
        <footer>Powered and Maintained by Doane BrightPath Digital</footer>
      </body>
    </html>
  );
}
