import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ["@anyriichi/shared"],
  // /@handle user pages (D-062): a folder can't start with "@" (parallel-route slot), so rewrite to u/[handle].
  async rewrites() {
    return {
      beforeFiles: [{ source: "/:lang(en|ja)/@:handle([A-Za-z0-9_]{3,15})", destination: "/:lang/u/:handle" }],
      afterFiles: [],
      fallback: [],
    };
  },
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
