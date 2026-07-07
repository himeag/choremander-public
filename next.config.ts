import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow an alternate build directory (e.g. the E2E dev server) so it doesn't
  // share `.next` with `npm run dev` and trip Next's single dev-server lock.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
};

export default nextConfig;
