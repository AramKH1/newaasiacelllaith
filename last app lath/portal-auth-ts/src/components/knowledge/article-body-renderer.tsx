"use client";

type ProcessBlock = {
  type?: string;
  text?: string;
  textAr?: string;
  textKu?: string;
  label?: string;
  labelAr?: string;
  labelKu?: string;
  value?: string;
  valueAr?: string;
  valueKu?: string;
  url?: string;
  urls?: string;
  alt?: string;
  caption?: string;
  imageUrl?: string;
  lang?: string;
};

type ArticlePayload = {
  title?: string;
  titleAr?: string;
  titleKu?: string;
  exc?: string;
  excAr?: string;
  excKu?: string;
  content?: string;
  contentAr?: string;
  contentKu?: string;
  scriptEn?: string;
  scriptAr?: string;
  scriptKu?: string;
  path?: string;
  priceName?: string;
  priceOld?: string;
  priceNew?: string;
  price?: string | null;
  date?: string;
  effectiveDate?: string;
  exceptions?: string;
  escalation?: string;
  crmPath?: string;
  tableRows?: { label: string; value: string; style?: Record<string, unknown> }[];
  steps?: ProcessBlock[];
  processBlocks?: ProcessBlock[];
  att?: boolean;
  related?: string[];
  attachments?: string[];
  imageUrl?: string;
  imageAlt?: string;
  tags?: string[];
};

type Props = {
  bodyMarkdown: string;
  summary?: string;
  lang?: string;
  articlePath?: string;
  articleCode?: string;
};

function unpackBody(md: string): ArticlePayload | null {
  const s = String(md || "").trim();
  // Find the PORTAL_KB_JSON marker anywhere in the string
  const marker = "<!--PORTAL_KB_JSON-->";
  const idx = s.indexOf(marker);
  if (idx === -1) return null;
  try {
    const jsonStr = s.slice(idx + marker.length).replace(/^\n/, "");
    const o = JSON.parse(jsonStr);
    return o && o.payload ? o.payload : null;
  } catch {
    return null;
  }
}

function getLocalizedText(block: ProcessBlock | ArticlePayload, key: string, lang: string): string {
  const suffix: Record<string, string> = { en: "", ar: "Ar", ku: "Ku" };
  const order = [lang, "en", "ar", "ku"].filter((v, i, arr) => arr.indexOf(v) === i);
  for (const pick of order) {
    const k = key + (suffix[pick] || "");
    const v = String((block as any)?.[k] || "").trim();
    if (v) return v;
  }
  return String((block as any)?.[key] || "").trim();
}

export function ArticleBodyRenderer({ bodyMarkdown, summary, lang = "en", articlePath, articleCode }: Props) {
  const payload = unpackBody(bodyMarkdown);

  // If not PORTAL_KB_JSON format, render as plain pre-wrap text
  if (!payload) {
    return (
      <div>
        {summary && (
          <div className="as">
            <div className="as-ttl">Summary</div>
            <p className="ap">{summary}</p>
          </div>
        )}
        <div className="as">
          <div className="as-ttl">Article body</div>
          <div className="ap" style={{ whiteSpace: "pre-wrap", fontFamily: "IBM Plex Mono, monospace", fontSize: 13, lineHeight: 1.65 }}>
            {bodyMarkdown}
          </div>
        </div>
      </div>
    );
  }

  const blocks: ProcessBlock[] = payload.processBlocks || payload.steps || [];
  const localizedSummary = getLocalizedText(payload, "exc", lang) || summary || "";
  const localizedContent = getLocalizedText(payload, "content", lang);
  const localizedScript = getLocalizedText(payload, "script", lang) || getLocalizedText(payload, "scriptEn", "en");

  // Price formatting
  const priceOld = payload.priceOld || "";
  const priceNew = payload.priceNew || "";
  const priceName = payload.priceName || "";
  const effectiveDate = payload.effectiveDate || payload.date || "";

  // Table rows from payload
  const tableRows = payload.tableRows || [];

  // Render process blocks
  const elements: React.ReactNode[] = [];
  let stepN = 1;
  let pendingTableRows: { label: string; value: string; style?: Record<string, unknown> }[] = [];

  function flushTable() {
    if (!pendingTableRows.length) return;
    elements.push(
      <div className="as" key={`tbl-${elements.length}`}>
        <table className="inf-tbl">
          <tbody>
            {pendingTableRows.map((row, i) => (
              <tr key={i}>
                <td>{row.label}</td>
                <td style={row.style as any}>{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    pendingTableRows = [];
  }

  blocks.forEach((b, idx) => {
    const type = String(b?.type || "paragraph").toLowerCase();
    const txt = getLocalizedText(b, "text", lang);
    const lbl = getLocalizedText(b, "label", lang);
    const val = getLocalizedText(b, "value", lang);

    if (type === "tablerow") {
      if (lbl || val) pendingTableRows.push({ label: lbl, value: val });
      return;
    }
    flushTable();

    if (type === "heading" && txt) {
      elements.push(
        <div className="as" key={`h-${idx}`}>
          <div className="as-ttl">{txt}</div>
        </div>
      );
      return;
    }
    if (type === "paragraph" && txt) {
      elements.push(
        <div className="as" key={`p-${idx}`}>
          <p className="ap">{txt}</p>
        </div>
      );
      return;
    }
    if (type === "step" && txt) {
      const stepImg = String(b?.imageUrl || "").trim();
      elements.push(
        <div className="as" key={`s-${idx}`}>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <div style={{ width: 24, height: 24, borderRadius: "50%", background: "var(--R, #dc2626)", color: "#fff", fontSize: 12, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 2 }}>
              {stepN++}
            </div>
            <div style={{ flex: 1 }}>
              <p className="ap" style={{ margin: 0 }}>{txt}</p>
              {stepImg && (
                <img src={stepImg} loading="lazy" style={{ display: "block", width: "100%", maxHeight: 240, objectFit: "cover", borderRadius: 8, border: "1.5px solid var(--G200, #e5e7eb)", marginTop: 8 }} alt="" />
              )}
            </div>
          </div>
        </div>
      );
      return;
    }
    if (type === "warning" && txt) {
      elements.push(
        <div className="as" key={`w-${idx}`}>
          <div className="callout co-w">⚠️ {txt}</div>
        </div>
      );
      return;
    }
    if (type === "note" && txt) {
      elements.push(
        <div className="as" key={`n-${idx}`}>
          <div className="callout co-i">ℹ️ {txt}</div>
        </div>
      );
      return;
    }
    if (type === "script" && txt) {
      elements.push(
        <div className="as" key={`sc-${idx}`}>
          <div className="as-ttl">Customer script</div>
          <div className="callout co-i">💬 <em>{txt}</em></div>
        </div>
      );
      return;
    }
    if (type === "crm" && txt) {
      elements.push(
        <div className="as" key={`crm-${idx}`}>
          <div className="as-ttl">CRM Path</div>
          <div className="crm-path">{txt}</div>
        </div>
      );
      return;
    }
    if (type === "attachment") {
      const url = String(b?.url || "").trim();
      const label = txt || "Open attachment";
      if (url) {
        elements.push(
          <div className="as" key={`att-${idx}`}>
            <a href={url} target="_blank" rel="noopener" style={{ fontSize: 13, color: "var(--BL, #2563eb)", fontWeight: 700, textDecoration: "none" }}>📎 {label}</a>
          </div>
        );
      }
      return;
    }
    if (type === "image") {
      const url = String(b?.url || "").trim();
      const alt = String(b?.alt || "").trim() || "Article image";
      const cap = String(b?.caption || "").trim();
      if (url) {
        elements.push(
          <div className="as" key={`img-${idx}`}>
            <img src={url} alt={alt} loading="lazy" style={{ display: "block", width: "100%", maxHeight: 320, objectFit: "cover", borderRadius: 10, border: "1.5px solid var(--G200, #e5e7eb)" }} />
            {cap && <div style={{ marginTop: 6, fontSize: 11, color: "var(--G400, #9ca3af)" }}>{cap}</div>}
          </div>
        );
      }
      return;
    }
    if (type === "gallery") {
      const urls = String(b?.urls || "").split("\n").map(x => x.trim()).filter(Boolean).slice(0, 8);
      if (urls.length) {
        elements.push(
          <div className="as" key={`gal-${idx}`}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
              {urls.map((u, i) => (
                <img key={i} src={u} loading="lazy" style={{ width: "100%", height: 92, objectFit: "cover", borderRadius: 8, border: "1.5px solid var(--G200, #e5e7eb)" }} alt="" />
              ))}
            </div>
          </div>
        );
      }
      return;
    }
    if (txt) {
      elements.push(
        <div className="as" key={`txt-${idx}`}>
          <p className="ap">{txt}</p>
        </div>
      );
    }
  });
  flushTable();

  return (
    <div>
      {/* Summary */}
      {localizedSummary && (
        <div className="as">
          <div className="as-ttl">Summary</div>
          <p className="ap">{localizedSummary}</p>
        </div>
      )}

      {/* Price change alert */}
      {priceOld && priceNew && (
        <div className="as">
          <div className="callout co-w" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <span>⚠️ <strong>Price Change{effectiveDate ? ` — ${effectiveDate}` : ""}</strong></span>
            <span>Price increased from IQD {priceOld} to</span>
            <strong style={{ color: "#fca5a5" }}>IQD {priceNew}</strong>
          </div>
        </div>
      )}

      {/* Date info */}
      {!priceOld && effectiveDate && (
        <div className="as">
          <div className="callout co-i">📅 <strong>Date:</strong> {effectiveDate}</div>
        </div>
      )}

      {/* Standalone table rows from payload */}
      {tableRows.length > 0 && (
        <div className="as">
          <div className="as-ttl">Price, Validity &amp; Conditions</div>
          <table className="inf-tbl">
            <tbody>
              {tableRows.map((row, i) => (
                <tr key={i}>
                  <td>{row.label}</td>
                  <td style={row.style as any}>{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Process blocks */}
      {elements}

      {/* CRM path from payload */}
      {payload.crmPath && !blocks.some(b => b.type === "crm") && (
        <div className="as">
          <div className="as-ttl">CRM Path</div>
          <div className="crm-path">{payload.crmPath}</div>
        </div>
      )}

      {/* Content */}
      {localizedContent && !blocks.length && (
        <div className="as">
          <div className="as-ttl">Content</div>
          <p className="ap">{localizedContent}</p>
        </div>
      )}

      {/* Script */}
      {localizedScript && !blocks.some(b => b.type === "script") && (
        <div className="as">
          <div className="as-ttl">Customer script</div>
          <div className="callout co-i">💬 <em>{localizedScript}</em></div>
        </div>
      )}

      {/* Knowledge path */}
      {articlePath && (
        <div className="as">
          <div className="as-ttl">Knowledge path</div>
          <p className="ap">Category: <strong>{articlePath}</strong>. Reference {articleCode || ""}.</p>
        </div>
      )}

      {/* Tags */}
      {payload.tags && payload.tags.length > 0 && (
        <div className="as">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {payload.tags.map((tag, i) => (
              <span key={i} style={{ background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, padding: "2px 8px", fontSize: 12, color: "#94a3b8" }}>{tag}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
