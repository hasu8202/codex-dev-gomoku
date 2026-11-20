import type { Move } from "../shared/game";
import type { MatchOutcome, Player } from "../shared/protocol";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init?.method ?? "GET",
      headers: init?.body ? { "content-type": "application/json" } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "通信できませんでした。電波の状態を確かめてください");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `エラー (${res.status})`);
  return data as T;
}

export const api = {
  session: () => call<{ passed: boolean }>("/api/session"),
  gate: (passphrase: string) => call<{ passed: boolean }>("/api/gate", { method: "POST", body: { passphrase } }),
  players: () => call<{ players: Player[] }>("/api/players").then((r) => r.players),
  createPlayer: (name: string) =>
    call<{ player: Player; created: boolean }>("/api/players", { method: "POST", body: { name } }),
  recordMatch: (b: { blackId: string; whiteId: string; moves: Move[]; resigned?: "black" | "white" }) =>
    call<{ outcome: MatchOutcome }>("/api/matches", { method: "POST", body: b }).then((r) => r.outcome),
  createRoom: () => call<{ code: string }>("/api/rooms", { method: "POST", body: {} }).then((r) => r.code),
  checkRoom: (code: string) => call<{ code: string }>(`/api/rooms/${encodeURIComponent(code)}`),
};

// この端末で最近使ったアカウント(並び順と、オンライン用の「自分」)
const RECENT = "gomoku.recent";
export function recentIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function touchRecent(id: string) {
  try {
    localStorage.setItem(RECENT, JSON.stringify([id, ...recentIds().filter((x) => x !== id)].slice(0, 30)));
  } catch {
    // 保存できない環境では並び替えだけ諦める
  }
}

export function readPref(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}
export function writePref(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // 無視
  }
}
