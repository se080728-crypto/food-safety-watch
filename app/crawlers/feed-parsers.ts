export type ParsedEntry = { title: string; link: string; description: string; publishedAt: string; publisher?: string };

export const USER_AGENT = "FoodSafetyWatch/1.0 (+https://se080728-crypto.github.io/food-safety-watch/)";

/**
 * Fetches a page as text, retrying once. Some government sites answer slowly
 * from GitHub's overseas machines, so callers can allow a longer timeout.
 */
export async function fetchText(url: string, options: { timeoutMs?: number; retries?: number; accept?: string } = {}) {
  const { timeoutMs = 7_000, retries = 1, accept = "application/json, application/rss+xml, application/xml, text/html;q=0.9, */*;q=0.8" } = options;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { headers: { Accept: accept, "User-Agent": USER_AGENT }, signal: controller.signal });
      if (!response.ok) throw new Error(`${url} returned ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Could not fetch ${url}`);
}

/**
 * TFDA republishes every county health bureau's food-safety press releases at
 * https://www.fda.gov.tw/TC/csmnews.aspx as an HTML table (title, bureau, date).
 */
export function parseTfdaCountyNews(html: string): ParsedEntry[] {
  const body = html.split(/<tbody>/i)[1]?.split(/<\/tbody>/i)[0] ?? "";
  return body.split(/<tr>/i).slice(1).flatMap((row) => {
    const link = row.match(/<a\b[^>]*href="([^"]*csmnewsContent\.aspx[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((match) => plainText(match[1]));
    const date = cells.find((cell) => /^\d{4}\/\d{2}\/\d{2}$/.test(cell));
    if (!link || !date) return [];
    const publisher = cells[cells.length - 2] ?? "";
    return [{
      title: plainText(link[2]),
      link: new URL(decodeEntities(link[1]), "https://www.fda.gov.tw/TC/").toString(),
      description: "",
      publishedAt: `${date.replace(/\//g, "-")}T12:00:00+08:00`,
      publisher,
    }];
  });
}

/** "臺北市政府衛生局" / "台中市衛生局" → "臺北市" / "臺中市". */
export function countyFromPublisher(publisher: string) {
  const match = publisher.replace(/台/g, "臺").match(/^(.{2}[縣市])/);
  return match?.[1] ?? "";
}

export function decodeEntities(value: string) {
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name: string) => entities[name.toLowerCase()] ?? match);
}

export function tagValue(block: string, tag: string) {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match?.[1]?.trim() ?? "";
}

export function plainText(value: string) {
  let text = decodeEntities(value).replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "");
  text = decodeEntities(text);
  return text.replace(/<br\s*\/?\s*>/gi, "。 ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function parseRss(xml: string): ParsedEntry[] {
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((match) => ({
    title: plainText(tagValue(match[1], "title")),
    link: plainText(tagValue(match[1], "link")),
    description: plainText(tagValue(match[1], "description")),
    publishedAt: plainText(tagValue(match[1], "pubDate")),
  }));
}

export function parseNewsSitemap(xml: string): ParsedEntry[] {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)].map((match) => ({
    title: plainText(tagValue(match[1], "news:title")),
    link: decodeEntities(tagValue(match[1], "loc")),
    description: plainText(tagValue(match[1], "news:keywords")),
    publishedAt: plainText(tagValue(match[1], "news:publication_date") || tagValue(match[1], "lastmod")),
  }));
}

export function parseYahooArchive(html: string): ParsedEntry[] {
  const dates = new Map<string, string>();
  for (const match of html.matchAll(/\\"canonicalUrl\\":\{\\"url\\":\\"([^\"]+)\\"\}[\s\S]{0,5000}?\\"pubDate\\":\\"([^\"]+)\\"/g)) {
    dates.set(decodeEntities(match[1]), match[2]);
  }

  const entries = [...html.matchAll(/<li\b[^>]*class=["'][^"']*stream-card[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)].flatMap((match) => {
    const block = match[1];
    const heading = block.match(/<h3\b[\s\S]*?<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h3>/i);
    if (!heading) return [];
    const link = decodeEntities(heading[1]);
    if (!/^https:\/\/tw\.(?:news|stock)\.yahoo\.com\//i.test(link)) return [];
    const description = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? "";
    return [{
      title: plainText(heading[2]),
      link,
      description: plainText(description),
      publishedAt: dates.get(link) ?? "",
    }];
  });

  return [...new Map(entries.map((entry) => [entry.link, entry])).values()];
}

type MsnArticle = {
  type?: string;
  title?: string;
  abstract?: string;
  url?: string;
  publishedDateTime?: string;
};

function cleanMsnArticleUrl(value: string) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return value;
  }
}

export function parseMsnJson(json: string): ParsedEntry[] {
  const document = JSON.parse(json) as unknown;
  const entries: ParsedEntry[] = [];
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    const candidate = value as MsnArticle;
    if (
      candidate.type === "article"
      && candidate.title
      && candidate.url
      && candidate.publishedDateTime
      && /^https:\/\/www\.msn\.com\/zh-tw\//i.test(candidate.url)
    ) {
      entries.push({
        title: candidate.title,
        link: cleanMsnArticleUrl(candidate.url),
        description: candidate.abstract ?? "",
        publishedAt: candidate.publishedDateTime,
      });
    }
    for (const child of Object.values(value)) {
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  };
  visit(document);
  return [...new Map(entries.map((entry) => [entry.link, entry])).values()];
}

/** 英國食品標準局（FSA）食品警訊 API：召回、過敏原警訊。 */
export function parseFsaAlerts(json: string): ParsedEntry[] {
  const data = JSON.parse(json) as { items?: Array<Record<string, unknown>> };
  return (data.items ?? []).map((item) => {
    const problems = (item.problem as Array<{ riskStatement?: string }> | undefined) ?? [];
    const products = (item.productDetails as Array<{ productName?: string }> | undefined) ?? [];
    const risk = problems.map((problem) => problem.riskStatement ?? "").filter(Boolean).join(" ");
    const names = products.map((product) => product.productName ?? "").filter(Boolean).slice(0, 5).join("; ");
    return {
      title: String(item.title ?? "").replace(/^Update \d+ - /, ""),
      link: String(item.alertURL ?? item["@id"] ?? ""),
      description: [risk, names ? `Products: ${names}.` : ""].filter(Boolean).join(" "),
      publishedAt: String(item.modified ?? item.created ?? ""),
    };
  });
}

/** Bing 新聞搜尋的 RSS：連結是 Bing 的轉址，原文網址放在 url 參數裡；來源媒體在 News:Source。 */
export function parseBingNewsRss(xml: string): ParsedEntry[] {
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((match) => {
    const redirect = decodeEntities(tagValue(match[1], "link"));
    let link = redirect;
    try { link = new URL(redirect).searchParams.get("url") ?? redirect; } catch { /* keep the redirect */ }
    return {
      title: plainText(tagValue(match[1], "title")),
      link,
      description: plainText(tagValue(match[1], "description")),
      publishedAt: plainText(tagValue(match[1], "pubDate")),
      publisher: plainText(tagValue(match[1], "News:Source")) || undefined,
    };
  });
}
