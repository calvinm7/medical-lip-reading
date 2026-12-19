import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* `next dev` otherwise writes a CLAUDE.md pointing at an
     AGENTS.md it never generates here. */
  agentRules: false,
  async headers() {
    /* The MediaPipe WASM (~12MB) and detector model never change
       within a deployment; without immutable caching iOS Safari
       re-pays the download on revisits over hospital WiFi. */
    return [
      {
        source: "/:prefix(mediapipe|models)/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
