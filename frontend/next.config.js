/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:4000/api/:path*",
      },
      {
        source: "/auth/:path*",
        destination: "http://localhost:4000/auth/:path*",
      },
      {
        source: "/admin/:path*",
        destination: "http://localhost:4000/admin/:path*",
      },
    ];
  },
};

module.exports = nextConfig;
