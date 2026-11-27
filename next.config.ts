import type { NextConfig } from "next";

// cacheComponents is deliberately off: every screen in Parchi shows live encounter data.
const nextConfig: NextConfig = {
  // Enable standalone tracing in Docker (`NEXT_STANDALONE=1`) while keeping `npx next start` frictionless locally.
  ...(process.env.NEXT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // NEXT_DIST_DIR lets a second, isolated build/test server run beside the serving one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
