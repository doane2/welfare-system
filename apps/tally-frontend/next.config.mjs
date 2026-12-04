const BACKEND_URL = process.env.NEXT_PUBLIC_TALLY_API_URL || "http://localhost:5001"

// A Vercel build without the API URL would silently proxy everything to localhost: fail the build instead.
if (process.env.VERCEL && !process.env.NEXT_PUBLIC_TALLY_API_URL) {
  throw new Error("NEXT_PUBLIC_TALLY_API_URL must be set in Vercel (the Render URL of the Tally API)")
}

const nextConfig = {
  async rewrites() {
    return {
      beforeFiles: [{ source: "/api/tally/:path*", destination: `${BACKEND_URL}/api/tally/:path*` }],
      afterFiles: [],
      fallback: [],
    }
  },
  async headers() {
    const security = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    ]
    return [
      { source: "/:path*", headers: security },
      { source: "/admin/:path*", headers: [{ key: "Cache-Control", value: "no-store" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ]
  },
  poweredByHeader: false,
}

export default nextConfig