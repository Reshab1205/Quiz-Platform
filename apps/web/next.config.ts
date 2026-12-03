import type { NextConfig } from "next";

const defaultApiUrl =
  process.env.VERCEL === "1"
    ? "https://quiz-platform-five-lemon.vercel.app"
    : "http://localhost:4000";

const apiUrl = (process.env.API_URL || defaultApiUrl).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
