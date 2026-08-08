import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output keeps the Docker image slim (server.js + pruned deps).
  output: "standalone",
  poweredByHeader: false,
};

export default nextConfig;
