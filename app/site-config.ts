/** 網站部署位置。GitHub Actions 建置時會設定這兩個環境變數。 */
export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Prefixes a path inside /public with the deployment base path. */
export function assetPath(path: string) {
  return `${basePath}${path}`;
}
