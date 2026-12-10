import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/member-documents/*": ["./docs/member-documents/*.pdf"],
  },
  turbopack: {
    root: path.join(__dirname),
  },
  experimental: {
    serverActions: {
      allowedOrigins: ["k3nlklnm-3000.inc1.devtunnels.ms", "localhost:3000"],
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "t3.storageapi.dev",
      },
    ],
  },
};

export default nextConfig;
