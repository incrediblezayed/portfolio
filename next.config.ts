import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // /let-go is a self-contained page in public/let-go.html
  async rewrites() {
    return [{ source: "/let-go", destination: "/let-go.html" }];
  },
};

export default nextConfig;
