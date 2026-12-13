import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  webpack: (config) => {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      "@stripe/stripe-js": false,
      "pino-pretty": false,
    };
    return config;
  },
};

export default nextConfig;
