import type { Metadata } from "next";
import { assetPath, siteUrl } from "./site-config";
import "./globals.css";

const ogImage = `${siteUrl}/og-v2.png`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "食先知｜食安風險，先一步知道",
  description: "為企業把關食品安全：每天四次彙整國內外食安事件與法規更新，判斷哪些事件需要公司今天處置。",
  icons: {
    icon: assetPath("/favicon.png"),
    shortcut: assetPath("/favicon.png"),
  },
  openGraph: {
    title: "食先知｜食安風險，先一步知道",
    description: "每日 4 次更新，30 天食安事件追蹤。",
    images: [{ url: ogImage, width: 1200, height: 630, alt: "食先知網站預覽" }],
    type: "website",
    locale: "zh_TW",
  },
  twitter: {
    card: "summary_large_image",
    title: "食先知｜食安風險，先一步知道",
    description: "每日 4 次更新，30 天食安事件追蹤。",
    images: [ogImage],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
