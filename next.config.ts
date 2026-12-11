import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  experimental: {
    // Live checks run several web-search calls in one server action.
    serverActions: { bodySizeLimit: "1mb" },
  },
};

export default nextConfig;
