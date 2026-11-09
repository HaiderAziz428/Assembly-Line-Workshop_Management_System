import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * The PDF renderer reads the bundled fonts and the logo from disk at
   * request time, so the tracing has to know about them or Vercel will not
   * upload them.
   */
  outputFileTracingIncludes: {
    "/api/invoice/[token]/pdf": ["./assets/**"],
  },

  async headers() {
    return [
      {
        // Listed first so the stricter invoice rule below can override it.
        source: "/:path*",
        headers: [
          // Nothing here is meant to be embedded, so no page can be framed
          // and clicked through by another site.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000",
          },
          { key: "Permissions-Policy", value: "geolocation=(), microphone=()" },
        ],
      },
      {
        // The public invoice URL is a bearer credential. It must never end
        // up in a search index.
        source: "/api/invoice/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
