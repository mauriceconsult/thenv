// next.config.ts
// Turbopack (default in Next.js 16) has an open bug with @uploadthing packages.
// We use --webpack for builds via package.json scripts until uploadthing ships a fix.
// See: https://github.com/pingdotgg/uploadthing/issues/1242

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // No turbopack config needed — webpack handles the build
};

export default nextConfig;
