import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

// ADR-01: the browser calls /api/v1 on the same origin; in dev Next forwards it to the Express API.
// In production the reverse proxy routes /api/v1 instead.
const API_URL = process.env.API_URL ?? "http://localhost:3005";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // npm run dev:phone: a phone opens the page by this machine's own address, which the dev server refuses unless listed here
  allowedDevOrigins: Object.values(networkInterfaces()).flat().filter((n) => n?.family === "IPv4").map((n) => n!.address),
  partialPrefetching: true,
  experimental: {
    // Next cuts a forwarded body at 10 MB by default and the upload then hangs. Keep this above EVIDENCE_MAX_MB (20)
    // so the API sees the whole file and answers 413 itself.
    proxyClientMaxBodySize: "25mb",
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
