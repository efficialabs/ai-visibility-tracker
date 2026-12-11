import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  outputFileTracingRoot: path.join(__dirname),
  experimental: {
    // Live checks run several web-search calls in one server action.
    serverActions: { bodySizeLimit: "1mb" },
  },
};

export default nextConfig;
