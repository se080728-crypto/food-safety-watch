export type ParsedEntry = { title: string; link: string; description: string; publishedAt: string };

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
