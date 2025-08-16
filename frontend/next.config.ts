import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.ebayimg.com',
      },
      {
        protocol: 'https',
        hostname: 'i.ebayimg.com',
      },
      {
        protocol: 'https',
        hostname: '**.ebaystatic.com',
      },
      {
        protocol: 'https',
        hostname: 'thumbs.ebaystatic.com',
      },
      {
        protocol: 'https',
        hostname: '**.vestiairecollective.com',
      },
      {
        protocol: 'https',
        hostname: '**.therealreal.com',
      },
      {
        protocol: 'https',
        hostname: '**.fashionphile.com',
      },
      {
        protocol: 'https',
        hostname: '**.rebag.com',
      },
      {
        protocol: 'https',
        hostname: '**.stockx.com',
      },
    ],
  },
};

export default nextConfig;
