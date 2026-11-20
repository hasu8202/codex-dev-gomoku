// 部屋とロビーへの WebSocket(切れたらつなぎ直す)
import { useEffect, useRef, useState } from "react";
import type { Color } from "../shared/game";
import type { ClientMsg, LobbyMsg, RoomState, RoomSummary, ServerMsg } from "../shared/protocol";

type Status = "connecting" | "open" | "closed";

function socketUrl(path: string) {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}${path}`;
}

/**
 * 共通: つなぎ直しと生存確認。onMessage が true を返したら、それ以上つなぎ直さない。
 * makeUrl はつなぐたびに呼ぶ(席の鍵など、途中で増える値を入れるため)。key が変わるとつなぎ直す
 */
function useSocket(key: string | null, makeUrl: () => string, onMessage: (data: string) => boolean | void) {
  const [status, setStatus] = useState<Status>("connecting");
  const wsRef = useRef<WebSocket | null>(null);
  const handler = useRef(onMessage);
  handler.current = onMessage;
  const urlRef = useRef(makeUrl);
  urlRef.current = makeUrl;

  useEffect(() => {
    if (!key) return;
    let stopped = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout>;
    const connect = () => {
      setStatus("connecting");
      const ws = new WebSocket(urlRef.current());
      wsRef.current = ws;
      ws.onopen = () => {
        retry = 0;
        setStatus("open");
      };
      ws.onmessage = (ev) => {
        if (ev.data === "pong") return;
        if (handler.current(ev.data as string)) stopped = true;
      };
      ws.onclose = () => {
        if (stopped) return;
        setStatus("closed");
        retry = Math.min(retry + 1, 5);
        timer = setTimeout(connect, 400 * 2 ** retry);
      };
    };
    // 1拍おいてからつなぐ(開発時の StrictMode で、すぐ捨てられる接続を作らないため)
    timer = setTimeout(connect, 0);
    const ping = setInterval(() => wsRef.current?.readyState === WebSocket.OPEN && wsRef.current.send("ping"), 25000);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(ping);
      wsRef.current?.close();
    };
  }, [key]);

  const send = (m: unknown) => {
    const ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(m));
    return true;
  };
  return { status, send };
}

// オンラインの席の鍵(部屋コードごと)。この端末で座った席にだけ戻れる
const SEATS = "gomoku.seats";
function seatMap(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(SEATS) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
const seatToken = (code: string): string | null => seatMap()[code] ?? null;
function saveSeatToken(code: string, token: string) {
  try {
    const entries = Object.entries(seatMap()).filter(([c]) => c !== code).slice(-19);
    localStorage.setItem(SEATS, JSON.stringify(Object.fromEntries([...entries, [code, token]])));
  } catch {
    // 保存できなければ、再読み込みしたときに席へ戻れないだけ
  }
}

export type Join = { role: "control"; token: string } | { role: "play"; playerId: string } | { role: "watch" };

export type RoomView = {
  state: RoomState | null;
  you: Color | "both" | "spectator";
  /** サーバー時刻 − 端末時刻(ミリ秒) */
  offset: number;
  status: Status;
  /** 一時的な知らせ(相手の番です など) */
  notice: string;
  /** 部屋に入れなかった理由(これが出たらつなぎ直さない) */
  fatal: string;
  send: (m: ClientMsg) => boolean;
};

export function useRoom(code: string, join: Join): RoomView {
  const [state, setState] = useState<RoomState | null>(null);
  const [you, setYou] = useState<RoomView["you"]>("spectator");
  const [offset, setOffset] = useState(0);
  const [notice, setNotice] = useState("");
  const [fatal, setFatal] = useState("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const q = new URLSearchParams({ role: join.role });
  if (join.role === "control") q.set("token", join.token);
  if (join.role === "play") q.set("player", join.playerId);
  const key = `/api/rooms/${encodeURIComponent(code)}/ws?${q}`;

  // 席の鍵はつなぐたびに読み直す(最初の接続で受け取り、つなぎ直しで使う)
  const makeUrl = () => {
    const seat = join.role === "play" ? seatToken(code) : null;
    return socketUrl(seat ? `${key}&seat=${encodeURIComponent(seat)}` : key);
  };

  const { status, send } = useSocket(key, makeUrl, (data) => {
    const msg = JSON.parse(data) as ServerMsg;
    if (msg.t === "seat") {
      saveSeatToken(code, msg.token);
    } else if (msg.t === "state") {
      setState(msg.state);
      setYou(msg.you);
      setOffset(msg.now - Date.now());
    } else if (msg.t === "error") {
      setNotice(msg.message);
      clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(""), 2800);
    } else if (msg.t === "closed") {
      setFatal(msg.message);
      return true;
    }
  });

  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  return { state, you, offset, status, notice, fatal, send };
}

export function useLobby(enabled = true): { waiting: RoomSummary[]; games: RoomSummary[]; status: Status } {
  const [lists, setLists] = useState<{ waiting: RoomSummary[]; games: RoomSummary[] }>({ waiting: [], games: [] });
  const { status } = useSocket(enabled ? "lobby" : null, () => socketUrl("/api/lobby/ws"), (data) => {
    const msg = JSON.parse(data) as LobbyMsg;
    if (msg.t === "lobby") setLists({ waiting: msg.waiting, games: msg.games });
  });
  return { ...lists, status };
}
