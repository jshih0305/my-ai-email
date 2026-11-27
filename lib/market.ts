// ---------- 市場資料：FinMind（台指期夜盤、美股四大指數） ----------
// 文件：https://finmind.github.io/  免費等級每小時 600 次，每天只抓一次很夠用

const FINMIND_URL = "https://api.finmindtrade.com/api/v4/data";

/** 一天的行情（漲跌是跟前一個交易日收盤比） */
export type Quote = {
  date: string; // YYYY-MM-DD，資料所屬交易日
  open: number;
  high: number;
  low: number;
  close: number;
  change: number;
  changePct: number;
};

/** 台指期夜盤：FinMind / 期交所把夜盤算在「下一個交易日」 */
export type NightFutures = Quote & {
  contract: string; // 合約月份，例如 202611
  volume: number; // 口
  sessionStart: string | null; // 夜盤開始那天（前一個交易日）15:00，到隔天（日曆日）05:00
  // 以下 2026-11-27 新增，舊紀錄沒有
  dayVolume?: number | null; // 同一合約在 sessionStart 當天日盤的成交量（口）
  volumeRatio?: number | null; // 夜盤量佔比 %＝夜盤量 ÷（當天日盤量 + 夜盤量），取到小數一位
};

/**
 * 夜盤量佔比的解讀：佔比高代表夜盤時段很可能有影響行情的新消息或重大事件。
 * < 30% 參考價值較低、30~40% 一般、> 40% 參考價值高
 */
export function volumeRatioLevel(ratio: number): { label: string; level: "low" | "normal" | "high" } {
  if (ratio < 30) return { label: "參考價值較低", level: "low" };
  if (ratio <= 40) return { label: "一般", level: "normal" };
  return { label: "參考價值高", level: "high" };
}

/** 顯示用：「夜盤量佔比 24.6%・參考價值較低」；舊紀錄或缺日盤資料時回傳 null */
export function volumeRatioText(n: Pick<NightFutures, "volumeRatio">): string | null {
  if (n.volumeRatio == null) return null;
  return `夜盤量佔比 ${n.volumeRatio.toFixed(1)}%・${volumeRatioLevel(n.volumeRatio).label}`;
}

/** YYYY-MM-DD 加一天（日曆日） */
function nextDay(d: string): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

/**
 * 夜盤實際交易時段（台北時間）。注意：夜盤收在開盤隔天 05:00，
 * 不是 date（下一個交易日）—— 週五夜盤是週五 15:00 ~ 週六 05:00，但 date 會是下週一。
 */
export function nightSession(n: Pick<NightFutures, "date" | "sessionStart">) {
  return {
    start: n.sessionStart,
    end: n.sessionStart ? nextDay(n.sessionStart) : n.date,
  };
}

const md = (d: string) => d.slice(5).replace("-", "/");

/** 顯示用：「11/06 15:00 ~ 11/07 05:00」 */
export function nightSessionLabel(n: Pick<NightFutures, "date" | "sessionStart">): string {
  const { start, end } = nightSession(n);
  return `${start ? `${md(start)} 15:00 ~ ` : ""}${md(end)} 05:00`;
}

/** 美股四大指數，依顯示順序排列；key 是存進 Market / MongoDB 的欄位名稱 */
export const US_INDICES = [
  { key: "dji", symbol: "^DJI", name: "道瓊工業" },
  { key: "spx", symbol: "^GSPC", name: "S&P 500" },
  { key: "ixic", symbol: "^IXIC", name: "那斯達克" },
  { key: "sox", symbol: "^SOX", name: "費城半導體" },
] as const;

export type USIndexKey = (typeof US_INDICES)[number]["key"];
export type USIndexSymbol = (typeof US_INDICES)[number]["symbol"];

/** 外資在台指期夜盤的交易口數（期交所「盤後交易時段」三大法人，外資及陸資） */
export type ForeignNight = {
  date: string; // YYYY-MM-DD，交易量歸屬日期，跟 NightFutures.date 一致
  long: number; // 多方交易口數
  short: number; // 空方交易口數
  net: number; // 多空交易口數淨額（正＝偏多、負＝偏空）
};

/** 2026-11-27 前的舊紀錄只有 sox、dji、沒有 foreignNight，所以這些欄位都是選填 */
export type Market = {
  night: NightFutures | null;
  foreignNight?: ForeignNight | null;
} & Partial<Record<USIndexKey, Quote | null>>;

/** 台北時間 N 天前的 YYYY-MM-DD */
function daysAgo(n: number): string {
  const d = new Date(Date.now() - n * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(d);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

async function finmind<T>(dataset: string, dataId: string, startDate: string): Promise<T[]> {
  const params = new URLSearchParams({ dataset, data_id: dataId, start_date: startDate });
  const token = process.env.FINMIND_TOKEN;
  const res = await fetch(`${FINMIND_URL}?${params}`, {
    cache: "no-store",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let j: { status?: number; msg?: string; data?: T[] };
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`FinMind 回傳非 JSON（HTTP ${res.status}）`);
  }
  // 額度用完時 HTTP 仍可能是 200，但 status 會是 402 之類
  if (!res.ok || j.status !== 200) {
    throw new Error(`FinMind ${dataset} 失敗：${j.msg ?? `HTTP ${res.status}`}`);
  }
  return j.data ?? [];
}

type FuturesRow = {
  date: string;
  futures_id: string;
  contract_date: string;
  open: number;
  max: number;
  min: number;
  close: number;
  spread: number;
  spread_per: number;
  volume: number;
  trading_session: "position" | "after_market";
};

/** 最新一場台指期（TX）夜盤，取成交量最大的單月合約（通常就是近月） */
export async function getNightFutures(): Promise<NightFutures> {
  // 往回抓 20 天，避免遇到農曆年等長假找不到資料
  const rows = await finmind<FuturesRow>("TaiwanFuturesDaily", "TX", daysAgo(20));

  const night = rows.filter(
    (r) => r.trading_session === "after_market" && /^\d{6}$/.test(r.contract_date) && r.close > 0,
  );
  const latestDate = night.map((r) => r.date).sort().at(-1);
  if (!latestDate) throw new Error("FinMind 找不到台指期夜盤資料");

  const r = night
    .filter((x) => x.date === latestDate)
    .reduce((a, b) => (b.volume > a.volume ? b : a));

  // 資料裡出現過的日期都是交易日；latestDate 的前一個交易日就是夜盤開始那天
  const tradingDays = [...new Set(rows.map((x) => x.date))].sort();
  const sessionStart = tradingDays.filter((d) => d < latestDate).at(-1) ?? null;

  // 夜盤量佔比：只看同一個合約（近月），日盤取夜盤開始那天的日盤
  const day = rows.find(
    (x) => x.date === sessionStart && x.trading_session === "position" && x.contract_date === r.contract_date,
  );
  const dayVolume = day ? day.volume : null;
  const volumeRatio =
    dayVolume != null && dayVolume + r.volume > 0
      ? Math.round((r.volume / (dayVolume + r.volume)) * 1000) / 10
      : null;

  return {
    date: r.date,
    contract: r.contract_date,
    open: r.open,
    high: r.max,
    low: r.min,
    close: r.close,
    change: r.spread,
    changePct: r.spread_per,
    volume: r.volume,
    sessionStart,
    dayVolume,
    volumeRatio,
  };
}

type USRow = { date: string; Open: number; High: number; Low: number; Close: number };

/** 美股指數最新一個交易日（日期為美國當地交易日），漲跌用前一天收盤計算 */
export async function getUSIndex(symbol: USIndexSymbol): Promise<Quote> {
  const rows = (await finmind<USRow>("USStockPrice", symbol, daysAgo(14)))
    .filter((r) => r.Close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const last = rows.at(-1);
  const prev = rows.at(-2);
  if (!last || !prev) throw new Error(`FinMind 找不到 ${symbol} 資料`);

  const change = last.Close - prev.Close;
  return {
    date: last.date,
    open: round2(last.Open),
    high: round2(last.High),
    low: round2(last.Low),
    close: round2(last.Close),
    change: round2(change),
    changePct: round2((change / prev.Close) * 100),
  };
}

// ---------- 外資夜盤多空淨額：期交所官網（FinMind 的夜盤三大法人要付費等級） ----------

const TAIFEX_AH_URL = "https://www.taifex.com.tw/cht/3/futContractsDateAhDown";

/** 淨額絕對值超過這個口數，代表外資態度明確 */
export const FOREIGN_CLEAR_THRESHOLD = 1000;

/**
 * 外資夜盤多空淨額的解讀：正數偏多、負數偏空；
 * 超過 ±1000 口代表外資態度明確，需要注意。
 */
export function foreignNetLevel(net: number): { side: string; label: string; clear: boolean } {
  const clear = Math.abs(net) > FOREIGN_CLEAR_THRESHOLD;
  const side = net > 0 ? "偏多" : net < 0 ? "偏空" : "多空持平";
  return { side, clear, label: net === 0 ? side : `${side}・態度${clear ? "明確" : "不明確"}` };
}

/** 顯示用：「外資夜盤多空淨額 -1,580 口・偏空・態度明確」 */
export function foreignNetText(f: ForeignNight): string {
  const sign = f.net > 0 ? "+" : "";
  return `外資夜盤多空淨額 ${sign}${f.net.toLocaleString()} 口・${foreignNetLevel(f.net).label}`;
}

/**
 * 取得某一場夜盤的外資多空淨額。date 用夜盤的「交易量歸屬日期」（＝NightFutures.date），
 * 例如 11/26 15:00 ~ 11/27 05:00 的夜盤查 11/27。期交所回傳 Big5 編碼的 CSV。
 */
export async function getForeignNight(date: string): Promise<ForeignNight> {
  const d = date.replaceAll("-", "/");
  const res = await fetch(TAIFEX_AH_URL, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ queryStartDate: d, queryEndDate: d, commodityId: "TXF" }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`期交所夜盤三大法人 HTTP ${res.status}`);
  const csv = new TextDecoder("big5").decode(await res.arrayBuffer());

  // 欄位：日期,商品名稱,身份別,多方交易口數,多方契約金額,空方交易口數,空方契約金額,多空交易口數淨額,...
  const row = csv
    .split(/\r?\n/)
    .map((l) => l.split(",").map((c) => c.trim()))
    .find((c) => c[0] === d && c[1] === "臺股期貨" && c[2]?.startsWith("外資"));
  if (!row) throw new Error(`期交所尚未公布 ${date} 夜盤外資資料`);

  return { date, long: Number(row[3]), short: Number(row[5]), net: Number(row[7]) };
}
