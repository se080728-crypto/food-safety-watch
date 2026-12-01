import Link from "next/link";
import { notFound } from "next/navigation";
import { buildActionItems, formatDateTime, riskMeta } from "../../data";
import { RiskBadge, SiteFooter, SiteNav } from "../../ui";
import { ARCHIVE_DAYS, getMonitoringHealth, listEvents } from "../../../lib/store";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return listEvents(ARCHIVE_DAYS).map((event) => ({ id: event.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = listEvents(ARCHIVE_DAYS).find((event) => event.id === id);
  return item ? { title: `${item.title}｜食安哨站`, description: item.summary } : {};
}

function splitParagraphs(text: string) {
  return text.match(/[^。！？!?]+[。！？!?]?/g)?.reduce<string[]>((paragraphs, sentence) => {
    const current = paragraphs[paragraphs.length - 1] ?? "";
    if (current.length < 150) paragraphs[paragraphs.length - 1] = `${current}${sentence.trim()}`;
    else paragraphs.push(sentence.trim());
    return paragraphs;
  }, [""]).filter(Boolean) ?? [text];
}

export default async function NewsDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = listEvents(ARCHIVE_DAYS).find((event) => event.id === id);
  if (!item) notFound();

  const details = item.details?.trim() && item.details.trim() !== item.summary.trim() ? item.details.trim() : "";
  const actionItems = buildActionItems(item).slice(0, 4);
  const facts = item.facts;
  const breakdown = item.riskBreakdown;
  const factRows = [
    ["產品／品項", facts?.products.join("、")],
    ["品牌", facts?.brands.join("、")],
    ["批號", facts?.batchNumbers.join("、")],
    ["有效日期", facts?.expiryDates.join("、")],
    ["檢驗結果", facts?.testResults.map((result) => `${result.analyte} ${result.value} ${result.unit}`).join("、")],
    ["地區", item.region],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const sources = item.relatedSources ?? [{ source: item.source, sourceUrl: item.sourceUrl, publishedAt: item.publishedAt, sourceType: item.sourceType }];
  const factors = breakdown ? [
    ["員工餐飲相關", breakdown.employeeDining],
    ["危害嚴重度", breakdown.severity],
    ["影響範圍", breakdown.scope],
    ["證據具體度", breakdown.evidenceSpecificity],
    ["來源可信度", breakdown.sourceCredibility],
    ["資料缺漏", breakdown.missingDataPenalty],
  ] as const : [];

  return (
    <>
      <SiteNav health={getMonitoringHealth()} />
      <main className="article">
        <header className="article-head">
          <p className="crumbs"><Link href="/#news">快訊</Link><span>›</span>{item.category}</p>
          <RiskBadge risk={item.risk} score={item.riskScore} />
          <h1>{item.title}</h1>
          <p className="article-lede">{item.summary}</p>
          <p className="article-meta">
            <time dateTime={item.publishedAt}>{formatDateTime(item.publishedAt)}</time>
            <span>·</span>{item.source}
            {sources.length > 1 && <><span>·</span>{item.eventSourceCount} 個來源、{item.reportCount} 則報導</>}
          </p>
        </header>

        <div className="article-body">
          {details && (
            <section>
              <h2>事件內容</h2>
              {splitParagraphs(details).map((paragraph, index) => <p key={`${index}-${paragraph.slice(0, 12)}`}>{paragraph}</p>)}
            </section>
          )}

          {factRows.length > 0 && (
            <section>
              <h2>可比對的資訊</h2>
              <dl className="facts">
                {factRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
            </section>
          )}

          <section>
            <h2>與員工餐飲的關係</h2>
            <p>{item.whyItMatters}</p>
            <div className="score tile">
              <div className="score-head">
                <span>綜合風險分數</span>
                <strong>{item.riskScore}<small> / 100</small></strong>
              </div>
              <div className={`meter risk-${item.risk}`}><i style={{ width: `${item.riskScore}%` }} /></div>
              {factors.length > 0 && (
                <ul className="factors">
                  {factors.map(([label, value]) => <li key={label}><span>{label}</span><b>{value > 0 ? `+${value}` : value}</b></li>)}
                </ul>
              )}
              <p className="fine">{riskMeta[item.risk].label}：{riskMeta[item.risk].description}{breakdown?.notes?.length ? `（${breakdown.notes.join("；")}）` : ""}</p>
            </div>
          </section>

          <section>
            <h2>建議行動</h2>
            <ol className="actions">
              {actionItems.map((action) => (
                <li key={`${action.audience}-${action.title}`}>
                  <span>{action.audience}</span>
                  <strong>{action.title}</strong>
                  <p>{action.detail}</p>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2>原始來源</h2>
            <div className="tile list-tile">
              {sources.map((source) => (
                <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer" className="list-row" key={source.sourceUrl}>
                  <time dateTime={source.publishedAt}>{formatDateTime(source.publishedAt)}</time>
                  <span>{source.source}</span>
                  <i aria-hidden="true">↗</i>
                </a>
              ))}
            </div>
            <p className="fine">內容擷取自原始文章並濃縮整理；品牌、批號、檢驗數值與最新處置以原始文章為準。</p>
          </section>
        </div>

        <nav className="article-next">
          <Link href="/#news" className="text-link">回到近 30 天快訊</Link>
          <Link href="/archive" className="text-link">開啟 5 年事件庫</Link>
        </nav>
      </main>
      <SiteFooter />
    </>
  );
}
