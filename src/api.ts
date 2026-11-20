import type { MatchDetail, MatchRow, Player, RoomMode, RoomState, Visibility } from "../shared/protocol";
import type { Rules } from "../shared/rules";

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

const post = <T>(path: string, body: unknown = {}) => call<T>(path, { method: "POST", body });

export type CreateRoom = {
  mode: RoomMode;
  visibility: Visibility;
  rules: Rules;
  blackId?: string;
  whiteId?: string;
};

export const api = {
  session: () => call<{ passed: boolean }>("/api/session"),
  gate: (passphrase: string) => post<{ passed: boolean }>("/api/gate", { passphrase }),
  players: () => call<{ players: Player[] }>("/api/players").then((r) => r.players),
  createPlayer: (name: string) => post<{ player: Player; created: boolean }>("/api/players", { name }),
  createRoom: (b: CreateRoom) => post<{ code: string; token: string | null }>("/api/rooms", b),
  roomInfo: (code: string) =>
    call<Pick<RoomState, "code" | "mode" | "visibility" | "status">>(`/api/rooms/${encodeURIComponent(code)}`),
  matches: (playerId: string) =>
    call<{ matches: MatchRow[] }>(`/api/players/${encodeURIComponent(playerId)}/matches`).then((r) => r.matches),
  match: (id: string) => call<{ match: MatchDetail }>(`/api/matches/${encodeURIComponent(id)}`).then((r) => r.match),
  admin: {
    session: () => call<{ admin: boolean }>("/api/admin/session").then((r) => r.admin),
    login: (password: string) => post<{ admin: boolean }>("/api/admin/login", { password }),
    logout: () => post<{ admin: boolean }>("/api/admin/logout"),
    rename: (id: string, name: string) =>
      post<{ players: Player[] }>(`/api/admin/players/${encodeURIComponent(id)}/rename`, { name }).then((r) => r.players),
    remove: (id: string) =>
      post<{ players: Player[] }>(`/api/admin/players/${encodeURIComponent(id)}/delete`).then((r) => r.players),
    merge: (keepId: string, removeId: string) =>
      post<{ players: Player[] }>("/api/admin/merge", { keepId, removeId }).then((r) => r.players),
  },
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

/** 再読み込みしても対局に戻れるよう、このタブで入っている部屋を覚える */
export type Resume = { code: string; role: "control"; token: string } | { code: string; role: "play"; meId: string };
const RESUME = "gomoku.resume";
export function readResume(): Resume | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(RESUME) ?? "null");
    return v && typeof v.code === "string" ? (v as Resume) : null;
  } catch {
    return null;
  }
}
export function writeResume(r: Resume | null) {
  try {
    if (r) sessionStorage.setItem(RESUME, JSON.stringify(r));
    else sessionStorage.removeItem(RESUME);
  } catch {
    // 無視
  }
}
