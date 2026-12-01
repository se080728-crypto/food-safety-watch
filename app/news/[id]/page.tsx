import Link from "next/link";
import { notFound } from "next/navigation";
import { buildActionItems, formatDateTime, riskMeta } from "../../data";
import { ARCHIVE_DAYS, listEvents } from "../../../lib/store";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return listEvents(ARCHIVE_DAYS).map((event) => ({ id: event.id }));
}

export default async function NewsDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = listEvents(ARCHIVE_DAYS).find((event) => event.id === id);
  if (!item) notFound();
  const risk = riskMeta[item.risk];
  let sourceHost = item.source;
  try { sourceHost = new URL(item.sourceUrl).hostname.replace(/^www\./, ""); } catch { /* keep the source name */ }
  const details = item.details?.trim()
    || `原文由${item.source}發布，事件分類為「${item.category}」，影響區域為${item.region}。目前應持續確認原文後續更新的產品品牌、批號、檢驗結果、流向與處置進度；對公司餐飲的主要影響是：${item.whyItMatters}`;
  const detailParagraphs = details.match(/[^。！？!?]+[。！？!?]?/g)?.reduce<string[]>((paragraphs, sentence) => {
    const current = paragraphs[paragraphs.length - 1] ?? "";
    if (current.length < 150) paragraphs[paragraphs.length - 1] = `${current}${sentence.trim()}`;
    else paragraphs.push(sentence.trim());
    return paragraphs;
  }, [""]).filter(Boolean) ?? [details];
  const actionItems = buildActionItems(item).slice(0, 6);
  const facts = item.facts;
  const breakdown = item.riskBreakdown;
  const factRows = [
    ["產品／品項", facts?.products.join("、")],
    ["品牌", facts?.brands.join("、")],
    ["批號", facts?.batchNumbers.join("、")],
    ["有效日期", facts?.expiryDates.join("、")],
    ["檢驗結果", facts?.testResults.map((result) => `${result.analyte} ${result.value} ${result.unit}`).join("、")],
  ].filter((row) => row[1]);

  return (
    <main className="detail-page">
      <header className="site-header">
        <div className="nav-shell">
          <Link href="/" className="brand" aria-label="食安哨站首頁"><span className="brand-mark" aria-hidden="true"><span /></span><span><strong>食安哨站</strong><small>FOOD SAFETY WATCH</small></span></Link>
          <Link href="/" className="back-link">← 返回近 30 天快訊</Link>
          <span className="live-status"><i />監測運作中</span>
        </div>
      </header>

      <article className="article-shell">
        <div className="article-crumb"><Link href="/">近 30 天快訊</Link><span>/</span><span>{item.category}</span></div>
        <header className="article-heading reveal">
          <div className="article-meta"><span className={`risk-pill risk-${item.risk}`}><i />{risk.label}</span><time>{formatDateTime(item.publishedAt)}</time><span>{item.source}</span></div>
          <h1>{item.title}</h1>
          <p>{item.summary}</p>
        </header>

        <div className="article-layout">
          <div className="article-body">
            <section className="reveal"><span className="article-label">原文重點</span><h2>目前掌握到什麼？</h2>{detailParagraphs.map((paragraph, index) => <p key={`${index}-${paragraph.slice(0, 18)}`}>{paragraph}</p>)}<p className="article-note">內容擷取自原始文章並濃縮整理；品牌、批號、檢驗數值與最新處置仍以文末原始文章為準。</p></section>
            {factRows.length > 0 && <section className="reveal"><span className="article-label">結構化資料</span><h2>可直接比對的產品資訊</h2><dl className="fact-list">{factRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
            <section className="reveal"><span className="article-label">風險判讀</span><h2>為什麼與員工餐飲有關？</h2><p>{item.whyItMatters}</p><div className="score-card"><div className="score-card-head"><span>綜合風險分數</span><strong>{item.riskScore}<small>/100</small></strong></div><div className="score-meter"><span style={{ width: `${item.riskScore}%` }} /></div>{breakdown ? <div className="score-factors score-factors-detailed"><span>員工餐飲 <b>+{breakdown.employeeDining}</b></span><span>危害嚴重度 <b>+{breakdown.severity}</b></span><span>影響範圍 <b>+{breakdown.scope}</b></span><span>證據具體度 <b>+{breakdown.evidenceSpecificity}</b></span><span>來源可信度 <b>+{breakdown.sourceCredibility}</b></span><span>資料缺漏 <b>{breakdown.missingDataPenalty}</b></span><span>人工調整 <b>{breakdown.manualAdjustment}</b></span></div> : <div className="score-factors"><span>餐飲相關度 <b>{item.relevance}</b></span><span>風險等級 <b>{risk.short}</b></span></div>}<p className="risk-model-note">模型 {breakdown?.modelVersion ?? "舊版規則"} · {(breakdown?.notes ?? ["尚無分項紀錄"]).join("；")}</p></div></section>
            <section className="reveal"><span className="article-label">建議行動</span><h2>今天可以先做什麼？</h2><div className="action-list">{actionItems.map((action, index) => <div className="action-box" key={`${action.audience}-${action.title}`}><span>{String(index + 1).padStart(2, "0")}</span><div><small>{action.audience}</small><strong>{action.title}</strong><p>{action.detail}</p></div></div>)}</div></section>
            <section className="original-source reveal"><div><span>事件來源（{item.reportCount ?? 1} 則報導）</span><strong>{item.source}</strong><small>{sourceHost}</small></div><div className="related-source-links">{(item.relatedSources ?? [{ source: item.source, sourceUrl: item.sourceUrl, publishedAt: item.publishedAt, sourceType: item.sourceType }]).map((source) => <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer" key={source.sourceUrl}>{source.source} · {formatDateTime(source.publishedAt)} ↗</a>)}</div></section>
          </div>

          <aside className="article-aside">
            <div className="aside-card"><span>事件分類</span><strong>{item.category}</strong><p>{item.region}</p></div>
            <div className="aside-card"><span>關鍵字</span><div className="tag-cloud">{item.tags.map((tag) => <i key={tag}>{tag}</i>)}</div></div>
            <div className="aside-card follow-card"><span>5 年追蹤</span><strong>結構化事件持續保留</strong><p>相同事件的多則報導會合併顯示，並保留各來源連結。</p><Link href="/archive">開啟事件庫 →</Link></div>
          </aside>
        </div>
      </article>

      <footer className="site-footer"><div className="footer-inner"><p>基礎規則風險判讀 · 原始資訊請以來源文章為準。</p><Link href="/">返回所有快訊 →</Link></div></footer>
    </main>
  );
}
