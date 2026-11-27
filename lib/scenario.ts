// ---------- 台股開盤劇本：依夜盤漲跌 × 外資夜盤多空淨額歸納成四種劇本 ----------
// 1. 夜盤漲跌結果 → 決定隔天開盤方向
// 2. 夜盤量佔比   → 確認方向可不可信
// 3. 外資多空淨額 → 判斷外資站在哪邊
// 這是依規則整理出的推測，不是 AI 生成，也不保證台股會照劇本走。

import {
  foreignNetLevel,
  volumeRatioLevel,
  type ForeignNight,
  type NightFutures,
} from "@/lib/market";

export type ScenarioId = 1 | 2 | 3 | 4;

export type Scenario = {
  id: ScenarioId | null; // null＝夜盤平盤或外資多空持平，無法對應劇本
  title: string; // 「劇本一」或「方向不明」
  condition: string; // 「夜盤上漲＋外資偏多」
  outlook: string[]; // 「開高」「續漲機率高」
  tone: "up" | "down" | "warn" | "rebound" | "neutral"; // 顯示顏色用
  tradingDay: string; // YYYY-MM-DD，此夜盤反映的台股交易日
  evidence: string[]; // 依據：三個數字各一行
  cautions: string[]; // 可信度提醒
};

export const SCENARIO_DISCLAIMER =
  "以上是依夜盤漲跌、夜盤量佔比與外資夜盤多空淨額整理出的推測。台股走勢通常與劇本相近，但不保證一定照劇本走，僅供參考，非投資建議。";

const SCENARIOS: Record<ScenarioId, Pick<Scenario, "title" | "condition" | "outlook" | "tone">> = {
  1: { title: "劇本一", condition: "夜盤上漲＋外資偏多", outlook: ["開高", "續漲機率高"], tone: "up" },
  2: { title: "劇本二", condition: "夜盤上漲＋外資偏空", outlook: ["先漲", "小心開高走低"], tone: "warn" },
  3: { title: "劇本三", condition: "夜盤下跌＋外資偏空", outlook: ["開低", "續跌機率高"], tone: "down" },
  4: { title: "劇本四", condition: "夜盤下跌＋外資偏多", outlook: ["先跌", "開低反彈"], tone: "rebound" },
};

function pickId(change: number, net: number): ScenarioId | null {
  if (change === 0 || net === 0) return null;
  if (change > 0) return net > 0 ? 1 : 2;
  return net < 0 ? 3 : 4;
}

/** 需要夜盤與外資資料都有才能判斷；舊紀錄或資料缺漏時回傳 null */
export function openingScenario(
  night: NightFutures | null | undefined,
  foreign: ForeignNight | null | undefined,
): Scenario | null {
  if (!night || !foreign || foreign.date !== night.date) return null;

  const id = pickId(night.change, foreign.net);
  const sign = (n: number) => (n > 0 ? "+" : "");
  const f = foreignNetLevel(foreign.net);

  const evidence = [
    `夜盤漲跌 ${sign(night.change)}${night.change.toLocaleString()} 點（${sign(night.changePct)}${night.changePct.toFixed(2)}%）→ ${
      night.change > 0 ? "開盤方向偏上" : night.change < 0 ? "開盤方向偏下" : "平盤，方向不明"
    }`,
    ...(night.volumeRatio != null
      ? [`夜盤量佔比 ${night.volumeRatio.toFixed(1)}% → ${volumeRatioLevel(night.volumeRatio).label}`]
      : []),
    `外資夜盤多空淨額 ${sign(foreign.net)}${foreign.net.toLocaleString()} 口 → ${f.label}`,
  ];

  const cautions: string[] = [];
  if (id !== null) {
    if (night.volumeRatio != null) {
      const level = volumeRatioLevel(night.volumeRatio).level;
      if (level === "low") cautions.push("夜盤量佔比低於 30%，夜盤方向的參考價值較低，劇本可信度打折。");
      if (level === "high") cautions.push("夜盤量佔比高於 40%，夜盤時段很可能有重大消息，劇本參考價值高。");
    }
    if (!f.clear) cautions.push("外資淨額未超過 ±1000 口，態度不明確，劇本的力道可能較弱。");
  }

  return {
    id,
    ...(id
      ? SCENARIOS[id]
      : {
          title: "方向不明",
          condition: night.change === 0 ? "夜盤平盤" : "外資多空持平",
          outlook: ["無法對應四種劇本", "開盤後再觀察"],
          tone: "neutral" as const,
        }),
    tradingDay: night.date,
    evidence,
    cautions,
  };
}

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

/** 「11/27（五）」 */
export function tradingDayLabel(d: string): string {
  const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
  return `${d.slice(5).replace("-", "/")}（${WEEKDAYS[wd]}）`;
}
