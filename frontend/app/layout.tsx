import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Providers from "./providers";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Luxury Resale - Find Authenticated Luxury Items",
  description: "Discover authenticated luxury fashion from top resale platforms. Compare prices across Vestiaire Collective, The RealReal, eBay, and more.",
  keywords: "luxury resale, designer fashion, authenticated luxury, second-hand designer, pre-owned luxury",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
