import type { NextConfig } from "next";

// GitHub Pages 會把網站放在 https://<帳號>.github.io/<專案名稱>/ 底下。
// 建置時由 GitHub Actions 設定 NEXT_PUBLIC_BASE_PATH（例如 /food-safety-watch）；本機預覽留空即可。
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
