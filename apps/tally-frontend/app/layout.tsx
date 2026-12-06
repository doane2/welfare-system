import type { Metadata, Viewport } from "next"
import "./globals.css"
import Providers from "./providers"

export const metadata: Metadata = {
  title: "Crater LED Display Mission",
  description: "One Church. One Mission. Let's Light Up Crater!",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://panel.sdacrater.org"),
  openGraph: {
    title: "Crater LED Display Mission",
    description: "One Church. One Mission. Let's Light Up Crater!",
    siteName: "SDA Church Crater",
    type: "website",
    locale: "en_KE",
    images: ["/images/hero.jpeg"],
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}