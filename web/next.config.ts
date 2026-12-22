import type { NextConfig } from "next";

// ADR-01: the browser calls /api/v1 on the same origin; in dev Next forwards it to the Express API.
// In production the reverse proxy routes /api/v1 instead.
const API_URL = process.env.API_URL ?? "http://localhost:3005";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Pages render only after the browser loads the session (AppShell → /auth/me), so the dev check for
    // instant navigation drops every page segment. Validate only segments that export `instant` explicitly.
    // shortcut: revisit when the session is read on the server (e.g. ExternalAccountSource, TBD-01)
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${API_URL}/api/v1/:path*` }];
  },
};

export default nextConfig;
