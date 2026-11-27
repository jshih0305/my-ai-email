import type { DailyBrief } from "@/lib/daily-brief";
import {
  foreignNetLevel,
  foreignNetText,
  nightSessionLabel,
  type Market,
  US_INDICES,
  volumeRatioLevel,
  volumeRatioText,
  type NightFutures,
  type Quote,
} from "@/lib/market";
import { openingScenario, SCENARIO_DISCLAIMER, tradingDayLabel, type Scenario } from "@/lib/scenario";

// 所有外部文字都要跳脫，避免破壞 HTML
const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// 只允許 http(s) 連結
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? esc(u) : "#");

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang TC','Microsoft JhengHei',Arial,sans-serif";

function section(title: string, body: string) {
  return `
  <tr><td style="padding:0 24px 20px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e4e4e7;border-radius:12px">
      <tr><td style="padding:20px">
        <h2 style="margin:0 0 12px;font-size:17px;color:#18181b">${title}</h2>
        ${body}
      </td></tr>
    </table>
  </td></tr>`;
}

const aiNote = (t?: string) =>
  t
    ? `<p style="margin:12px 0 0;padding:12px;background:#eef2ff;border-radius:8px;font-size:14px;line-height:1.7;color:#312e81"><b>AI 摘要：</b>${esc(t)}</p>`
    : "";

const errNote = (t?: string) =>
  `<p style="margin:0;color:#dc2626;font-size:14px">取得失敗：${esc(t ?? "無資料")}</p>`;

function statRow(cells: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells
    .map(
      ([label, value]) => `
    <td width="${Math.floor(100 / cells.length)}%" style="padding:4px">
      <div style="background:#f4f4f5;border-radius:8px;padding:10px">
        <div style="font-size:12px;color:#71717a">${esc(label)}</div>
        <div style="font-size:16px;font-weight:600;color:#18181b;margin-top:2px">${esc(value)}</div>
      </div>
    </td>`,
    )
    .join("")}</tr></table>`;
}

/** 2026-11-06 -> 11/06 */
const md = (d: string) => d.slice(5).replace("-", "/");

const signed = (q: Quote) => {
  const arrow = q.change > 0 ? "▲" : q.change < 0 ? "▼" : "";
  return `${arrow}${Math.abs(q.change).toLocaleString()}（${q.changePct.toFixed(2)}%）`;
};

function marketRow(
  name: string,
  sub: string | null | undefined,
  q: Quote | null,
  error?: string,
  last = false,
  note?: string, // 第二行補充（夜盤量佔比）
) {
  const border = last ? "" : "border-bottom:1px solid #f4f4f5;";
  if (!q) {
    return `<tr><td colspan="2" style="padding:10px 0;${border}">
      <div style="font-size:15px;font-weight:600;color:#18181b">${esc(name)}</div>${errNote(error)}</td></tr>`;
  }
  const color = q.change > 0 ? "#dc2626" : q.change < 0 ? "#16a34a" : "#18181b";
  // 有補充資訊時另起一列、跨兩欄，手機上才不會被右邊的數字擠到斷行；分隔線移到最後一列
  const mainBorder = note ? "" : border;
  return `<tr>
    <td style="padding:10px 0;${mainBorder}">
      <div style="font-size:15px;font-weight:600;color:#18181b">${esc(name)}</div>
      <div style="font-size:12px;color:#71717a;margin-top:2px">${esc(sub ?? "")}</div>
    </td>
    <td align="right" style="padding:10px 0;${mainBorder}white-space:nowrap">
      <div style="font-size:18px;font-weight:700;color:#18181b">${q.close.toLocaleString()}</div>
      <div style="font-size:13px;font-weight:600;color:${color}">${esc(signed(q))}</div>
    </td>
  </tr>${note ? `<tr><td colspan="2" style="padding:0 0 10px;${border}">${note}</td></tr>` : ""}`;
}

/** 夜盤補充資訊：量佔比（參考價值高用琥珀色）＋外資多空淨額（態度明確時用漲紅跌綠加粗） */
function nightNotes(n: NightFutures | null, f: Market["foreignNight"], fError?: string): string | undefined {
  if (!n) return undefined;
  const lines: string[] = [];
  const ratio = volumeRatioText(n);
  if (ratio) {
    const high = volumeRatioLevel(n.volumeRatio!).level === "high";
    lines.push(
      `<div style="font-size:12px;margin-top:2px;${high ? "color:#b45309;font-weight:600" : "color:#71717a"}">${esc(ratio)}</div>`,
    );
  }
  if (f) {
    const style = foreignNetLevel(f.net).clear
      ? `color:${f.net > 0 ? "#dc2626" : "#16a34a"};font-weight:600`
      : "color:#71717a";
    lines.push(`<div style="font-size:12px;margin-top:2px;${style}">${esc(foreignNetText(f))}</div>`);
  } else if (fError) {
    lines.push(`<div style="font-size:12px;margin-top:2px;color:#a1a1aa">外資夜盤多空淨額：${esc(fError)}</div>`);
  }
  return lines.join("") || undefined;
}

// 劇本配色：台股慣例漲紅跌綠；劇本二（開高走低）用琥珀色警示、劇本四（開低反彈）用藍色
const TONE: Record<Scenario["tone"], { fg: string; bg: string }> = {
  up: { fg: "#dc2626", bg: "#fef2f2" },
  down: { fg: "#16a34a", bg: "#f0fdf4" },
  warn: { fg: "#b45309", bg: "#fffbeb" },
  rebound: { fg: "#1d4ed8", bg: "#eff6ff" },
  neutral: { fg: "#52525b", bg: "#f4f4f5" },
};

function scenarioBody(s: Scenario) {
  const t = TONE[s.tone];
  const li = (x: string) => `<li style="margin-bottom:4px">${esc(x)}</li>`;
  return `
    <div style="background:${t.bg};border-radius:10px;padding:14px 16px">
      <div style="font-size:13px;font-weight:600;color:${t.fg}">${esc(s.title)}・${esc(s.condition)}</div>
      <div style="font-size:20px;font-weight:700;color:${t.fg};margin-top:4px">${esc(s.outlook.join("・"))}</div>
    </div>
    <div style="font-size:13px;color:#52525b;margin-top:12px;font-weight:600">判斷依據</div>
    <ul style="margin:4px 0 0;padding-left:18px;font-size:13px;line-height:1.6;color:#3f3f46">${s.evidence.map(li).join("")}</ul>
    ${
      s.cautions.length
        ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.6;color:#b45309">${s.cautions.map(li).join("")}</ul>`
        : ""
    }
    <p style="margin:12px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa">${esc(SCENARIO_DISCLAIMER)}</p>`;
}

const textQuote = (name: string, q: Quote | null) =>
  q ? `【${name} ${q.date}】${q.close.toLocaleString()} ${signed(q)}` : `【${name}】取得失敗`;

export function renderBriefEmail(b: DailyBrief): { subject: string; html: string; text: string } {
  const { weather: w, market: m, news, summary, errors } = b;

  // ----- 鼓勵 -----
  const encouragement = `
  <tr><td style="padding:0 24px 20px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fef3c7;border-radius:12px">
      <tr><td style="padding:20px">
        <h2 style="margin:0 0 8px;font-size:17px;color:#78350f">💪 今天給你的話</h2>
        <p style="margin:0;font-size:16px;line-height:1.8;color:#451a03">${esc(
          summary?.encouragement ?? "今天也要好好照顧自己！",
        )}</p>
      </td></tr>
    </table>
  </td></tr>`;

  // ----- 天氣 -----
  const weatherBody = w
    ? `<p style="margin:0 0 8px;font-size:20px;font-weight:600;color:#18181b">${esc(w.description)}</p>
       ${statRow([
         ["目前", `${w.currentTemp}°C`],
         ["最高", `${w.maxTemp}°C`],
         ["最低", `${w.minTemp}°C`],
         ["降雨", `${w.rainChance}%`],
       ])}${aiNote(summary?.weatherSummary)}`
    : errNote(errors?.weather);

  // ----- 市場：台指期夜盤、美股四大指數（台股慣例：漲紅跌綠）-----
  const n = m.night;
  const marketBody = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      ${marketRow(
        "台指期夜盤",
        n &&
          `${nightSessionLabel(n)}・${n.volume.toLocaleString()} 口`, // 不斷行空格：數字和「口」不要被拆開
        n,
        errors?.night,
        false,
        nightNotes(n, m.foreignNight, errors?.foreignNight),
      )}
      ${US_INDICES.map(({ key, name }, i) => {
        const q = m[key] ?? null;
        return marketRow(name, q && `美國 ${md(q.date)}`, q, errors?.[key], i === US_INDICES.length - 1);
      }).join("")}
    </table>${aiNote(summary?.marketSummary)}`;

  // ----- 台股開盤劇本（規則推測，資料不齊就不顯示）-----
  const scenario = openingScenario(m.night, m.foreignNight);

  // ----- 新聞：AI 挑選的重點；AI 失敗時退回顯示最新標題 -----
  const sourceOf = new Map(news.map((n) => [n.link, n.source]));
  const picks = summary?.newsSummary ?? [];
  const newsBody = picks.length
    ? picks
        .map((n) => {
          const tags = [n.scope, n.category, sourceOf.get(n.link)].filter(Boolean).join("・");
          return `
        <div style="margin-bottom:16px">
          ${tags ? `<div style="font-size:12px;color:#71717a;margin-bottom:2px">${esc(tags)}</div>` : ""}
          <a href="${safeUrl(n.link)}" style="font-size:15px;font-weight:600;color:#4338ca;text-decoration:none">${esc(n.title)}</a>
          <p style="margin:4px 0 0;font-size:14px;line-height:1.7;color:#52525b">${esc(n.summary)}</p>
        </div>`;
        })
        .join("")
    : news.length
      ? `<ul style="margin:0;padding-left:18px">${news
          .slice(0, 8)
          .map(
            (n) =>
              `<li style="margin-bottom:8px;font-size:14px;line-height:1.6"><a href="${safeUrl(
                n.link,
              )}" style="color:#18181b">${esc(n.title)}</a></li>`,
          )
          .join("")}</ul>`
      : errNote(errors?.news ?? "今天沒有新聞");

  const html = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>每日晨報 ${esc(b.date)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:${FONT}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5">
    <tr><td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px">
        <tr><td style="padding:28px 24px 20px">
          <h1 style="margin:0;font-size:24px;color:#18181b">☀️ 每日晨報</h1>
          <p style="margin:4px 0 0;font-size:14px;color:#71717a">${esc(b.date)}</p>
        </td></tr>
        ${encouragement}
        ${section(`🌤️ 今日天氣・${esc(w?.location ?? "台北")}`, weatherBody)}
        ${section("📊 台指期夜盤・美股", marketBody)}
        ${
          scenario
            ? section(`🧭 台股開盤劇本・${esc(tradingDayLabel(scenario.tradingDay))}（推測）`, scenarioBody(scenario))
            : ""
        }
        ${section("📰 今日重點新聞", newsBody)}
        <tr><td style="padding:8px 24px 28px;font-size:12px;color:#a1a1aa;text-align:center">
          由 my-ai-email 自動產生・股價資訊僅供參考，非投資建議
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  // 純文字版本（不支援 HTML 的郵件軟體會顯示這個）
  const text = [
    `每日晨報 ${b.date}`,
    "",
    `【今天給你的話】${summary?.encouragement ?? ""}`,
    "",
    w
      ? `【天氣・${w.location}】${w.description}，${w.minTemp}~${w.maxTemp}°C，降雨 ${w.rainChance}%`
      : "【天氣】取得失敗",
    textQuote("台指期夜盤", m.night),
    ...(m.night && volumeRatioText(m.night) ? [`  ${volumeRatioText(m.night)}`] : []),
    ...(m.foreignNight ? [`  ${foreignNetText(m.foreignNight)}`] : []),
    ...US_INDICES.map(({ key, name }) => textQuote(name, m[key] ?? null)),
    summary?.marketSummary ? `AI 摘要：${summary.marketSummary}` : "",
    "",
    ...(scenario
      ? [
          `【台股開盤劇本・${tradingDayLabel(scenario.tradingDay)}（推測）】${scenario.title}・${scenario.condition} → ${scenario.outlook.join("・")}`,
          ...scenario.evidence.map((e) => `  - ${e}`),
          ...scenario.cautions.map((c) => `  ※ ${c}`),
          `  ${SCENARIO_DISCLAIMER}`,
          "",
        ]
      : []),
    "【今日重點新聞】",
    ...(picks.length
      ? picks.map((n) => `- ${n.scope ? `[${n.scope}] ` : ""}${n.title}\n  ${n.summary}\n  ${n.link}`)
      : news.slice(0, 8).map((n) => `- ${n.title} ${n.link}`)),
  ].join("\n");

  return { subject: `☀️ 每日晨報 ${b.date}`, html, text };
}
