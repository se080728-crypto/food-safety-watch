import Link from "next/link";
import { notFound } from "next/navigation";
import { buildActionItems, formatDateTime, riskMeta } from "../../data";
import { RiskBadge, SiteFooter, SiteNav } from "../../ui";
import { ARCHIVE_DAYS, getMonitoringHealth, listEvents, storylineFor } from "../../../lib/store";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return listEvents(ARCHIVE_DAYS).map((event) => ({ id: event.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = listEvents(ARCHIVE_DAYS).find((event) => event.id === id);
  return item ? { title: `${item.title}｜食先知`, description: item.summary } : {};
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
    ["地區", facts?.locations.length ? facts.locations.join("、") : item.region],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const sources = item.relatedSources ?? [{ source: item.source, sourceUrl: item.sourceUrl, publishedAt: item.publishedAt, sourceType: item.sourceType }];
  const ai = item.ai;
  const storyline = storylineFor(item.id);
  const ratingRows = breakdown?.severity ? [
    ["危害嚴重度", `S${breakdown.severity.level}・${breakdown.severity.label}`, breakdown.severity.reason],
    ["供應鏈關聯", `E${breakdown.exposure.level}・${breakdown.exposure.label}`, breakdown.exposure.reason],
    ["事件狀態", breakdown.status.label, breakdown.adjustments.join("；")],
    ["可比對資訊", breakdown.actionable.length ? breakdown.actionable.join("、") : "尚無", breakdown.actionable.length ? "可直接與庫存、進貨單比對" : "需等待品牌、批號或流向公布"],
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
          {ai ? (
            <section className="report">
              <p className="report-note">本報告由 AI 依 {ai.sourceUrls.length} 篇原始報導重新撰寫，未轉載原文；數字與處置請以文末原始來源為準。</p>
              {ai.sections.map((section) => (
                <div key={section.heading}>
                  <h2>{section.heading}</h2>
                  {splitParagraphs(section.body).map((paragraph, index) => <p key={`${index}-${paragraph.slice(0, 12)}`}>{paragraph}</p>)}
                </div>
              ))}
            </section>
          ) : details && (
            <section>
              <h2>事件內容</h2>
              {splitParagraphs(details).map((paragraph, index) => <p key={`${index}-${paragraph.slice(0, 12)}`}>{paragraph}</p>)}
            </section>
          )}

          {storyline.length > 1 && (
            <section>
              <h2>事件進展</h2>
              <p>這起事件前後共有 {storyline.length} 則相關報導，依時間排列：</p>
              <ol className="storyline">
                {storyline.map((step) => (
                  <li key={step.id} className={step.id === item.id ? "is-current" : undefined}>
                    <time dateTime={step.publishedAt}>{formatDateTime(step.publishedAt).slice(0, 10)}</time>
                    {step.id === item.id
                      ? <strong>{step.title}<em>本則</em></strong>
                      : <Link href={`/news/${step.id}`}>{step.title}</Link>}
                  </li>
                ))}
              </ol>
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
            <h2>為什麼是「{riskMeta[item.risk].label}」</h2>
            <p>{riskMeta[item.risk].description}</p>
            <div className="score tile">
              <div className="score-head">
                <span className={`level level-${item.risk}`}>{riskMeta[item.risk].label}</span>
                <strong>{item.riskScore}<small> / 100</small></strong>
              </div>
              <div className={`meter risk-${item.risk}`}><i style={{ width: `${item.riskScore}%` }} /></div>
              {ratingRows.length > 0 && (
                <dl className="rating">
                  {ratingRows.map(([label, value, reason]) => (
                    <div key={label}><dt>{label}</dt><dd><strong>{value}</strong>{reason ? <span>{reason}</span> : null}</dd></div>
                  ))}
                </dl>
              )}
              <p className="fine">處置等級由「危害嚴重度 × 供應鏈關聯」決定，再依事件狀態調整；分數用於同等級內排序。{breakdown?.notes?.length ? `${breakdown.notes.join("；")}。` : ""}</p>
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
