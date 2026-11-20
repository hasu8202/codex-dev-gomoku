// 対局前に決める設定(持ち時間・禁じ手)と、時間の計算
export type Rules = {
  /** 1手の持ち時間(秒)。null なら持ち時間なし */
  time: number | null;
  /** true なら連珠ルール(黒だけ三三・四四・長連が禁じ手) */
  renju: boolean;
};

export const DEFAULT_RULES: Rules = { time: null, renju: false };
export const TIME_MIN = 1;
/** 1手5分まで(それ以上は持ち時間なしと変わらないため) */
export const TIME_MAX = 300;
export const TIME_PRESETS = [10, 30, 60] as const;

/** 送られてきた設定を確かめる。おかしければ null */
export function cleanRules(raw: unknown): Rules | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.renju !== "boolean") return null;
  if (r.time === null) return { time: null, renju: r.renju };
  if (typeof r.time !== "number" || !Number.isInteger(r.time) || r.time < TIME_MIN || r.time > TIME_MAX) return null;
  return { time: r.time, renju: r.renju };
}

export function timeLabel(sec: number): string {
  if (sec < 60) return `${sec}秒`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}分${s}秒` : `${m}分`;
}

/** 一覧や結果に出す短い説明。例: 「1手30秒・禁じ手あり」 */
export function rulesLabel(r: Rules): string {
  return `${r.time ? `1手${timeLabel(r.time)}` : "持ち時間なし"}・${r.renju ? "禁じ手あり" : "禁じ手なし"}`;
}

/** 残り時間(ミリ秒)。offset はサーバー時刻 − 端末時刻 */
export const timeLeft = (deadline: number, offset: number, now = Date.now()) => Math.max(0, deadline - (now + offset));

/** いくつかの予定時刻のうち一番早いもの(無ければ null)。部屋のアラーム1つを使い回すため */
export function earliest(...times: (number | null | undefined)[]): number | null {
  let best: number | null = null;
  for (const t of times) if (typeof t === "number" && (best === null || t < best)) best = t;
  return best;
}
