import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep `next dev` from writing AI-instruction files into the repo.
  agentRules: false,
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
