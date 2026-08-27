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
