/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["sql.js"],
  compress: true
};

module.exports = nextConfig;
