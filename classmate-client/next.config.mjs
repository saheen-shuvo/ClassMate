/** @type {import('next').NextConfig} */
const apiOrigin = (process.env.API_URL || "http://localhost:5001").replace(/\/+$/, "");

const nextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
