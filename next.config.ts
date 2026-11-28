import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Превью работает за HTTPS-прокси; HMR и dev-ресурсы должны принимать его origin.
  allowedDevOrigins: ["*.e2b.app", "*.arena.site"],
};

export default nextConfig;
