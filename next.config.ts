import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        // UploadThing CDN — current hostname
        protocol: "https",
        hostname: "uq8itzqjce.ufs.sh",
      },
      {
        // UploadThing CDN — legacy hostname (keep for existing images)
        protocol: "https",
        hostname: "utfs.io",
      },
      {
        // UploadThing CDN — wildcard covers all UploadThing app subdomains
        protocol: "https",
        hostname: "*.ufs.sh",
      },
    ],
  },
  // webpack for build/dev — uploadthing/Turbopack compatibility bug
  // Remove --webpack flags from package.json scripts when upstream fixes ship
};

export default nextConfig;
