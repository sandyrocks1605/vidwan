import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/geist-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-sans",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-mono",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#07111f",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000"
  ),
  title: "Vidwan — MUN • Debate • Leadership",
  description:
    "Build a confident voice through Model United Nations, debate and leadership. Research deeply, speak clearly and help shape what comes next.",
  icons: {
    icon: "/images/vidwan-logo.png",
    apple: "/images/vidwan-logo.png",
  },
  openGraph: {
    title: "Vidwan — MUN • Debate • Leadership",
    description:
      "Build a confident voice through Model United Nations, debate and leadership. Research deeply, speak clearly and help shape what comes next.",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
