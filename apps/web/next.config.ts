import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Proxy vers l'API : même origine pour le navigateur (cookie de session HttpOnly, protection CSRF de Nest).
  rewrites: async () => [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:3001"}/:path*` }],
  partialPrefetching: true,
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
