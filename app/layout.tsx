import type { Metadata } from "next";
import { assetPath, siteUrl } from "./site-config";
import "./globals.css";

const ogImage = `${siteUrl}/og-v2.png`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "食安哨站｜每日食品安全風險監測",
  description: "彙整國內外食品安全新聞，依員工餐飲相關度分級，提供每日四次監測更新與 30 天事件追蹤。",
  icons: {
    icon: assetPath("/favicon.png"),
    shortcut: assetPath("/favicon.png"),
  },
  openGraph: {
    title: "食安哨站｜讓食安風險，在進入餐桌前被看見",
    description: "每日 4 次更新，30 天食安事件追蹤。",
    images: [{ url: ogImage, width: 1200, height: 630, alt: "食安哨站網站預覽" }],
    type: "website",
    locale: "zh_TW",
  },
  twitter: {
    card: "summary_large_image",
    title: "食安哨站｜讓食安風險，在進入餐桌前被看見",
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
