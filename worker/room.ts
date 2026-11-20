// 対局の部屋(部屋コードごとに1つ)。同じ端末の対局もオンラインもここを通る。
// 手の正当性・勝敗・持ち時間(アラーム)・切断の扱いはここで決め、結果を D1 に記録する
import { DurableObject } from "cloudflare:workers";
import { boardOf, colorOf, findLine, illegalReason, MIN_RESIGN_MOVES, SIZE, type Color, type Move } from "../shared/game";
import type { ClientMsg, RoomMode, RoomState, RoomSummary, Seat, ServerMsg, Visibility } from "../shared/protocol";
import { earliest, type Rules } from "../shared/rules";
import { hit } from "./auth";
import { recordMatch } from "./db";

type Attachment = ({ role: "play"; playerId: string } | { role: "control" } | { role: "watch" }) & { since?: number };
const STALE_SOCKET_MS = 150 * 1000;
/** token: 同じ端末の対局を操作する鍵 / seats: オンラインの席ごとの鍵(座った画面だけが持つ。他人のなりすましを防ぐ) */
type Meta = { token: string | null; ip: string; idleAt: number; seats?: Partial<Record<Color, string>> };

const IDLE_MS = 24 * 60 * 60 * 1000; // 最後の操作から24時間で部屋を片付ける
/** 切断した人がこの時間戻らなければ、記録せずに中止 */
export const ABANDON_MS = 3 * 60 * 1000;
/** 同じ端末の対局の記録は、接続元ごとに10分20回まで(水増し対策) */
const LOCAL_RECORD_LIMIT = 20;

export type InitOptions = {
  code: string;
  mode: RoomMode;
  visibility: Visibility;
  rules: Rules;
  ip: string;
  /** 同じ端末のときだけ: 最初から席が決まっている */
  black?: Seat;
  white?: Seat;
};

const randomToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export class Room extends DurableObject<Env> {
  /** 最後にロビーへ送った内容(同じなら送らない)。起動し直した直後は null で必ず送る */
  private lastSummary: string | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // 画面からの生存確認は、部屋を起こさずに返す
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private load() {
    return this.ctx.storage.get<RoomState>("state");
  }
  private loadMeta() {
    return this.ctx.storage.get<Meta>("meta");
  }

  private async save(state: RoomState) {
    const meta = (await this.loadMeta())!;
    meta.idleAt = Date.now() + IDLE_MS;
    await this.ctx.storage.put({ state, meta });
    const next = earliest(meta.idleAt, state.status === "playing" ? state.deadline : null, state.abortAt);
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }

  /** 部屋を作る。既にあれば ok: false */
  async init(o: InitOptions): Promise<{ ok: boolean; token: string | null }> {
    if (await this.load()) return { ok: false, token: null };
    const token = o.mode === "local" ? randomToken() : null;
    await this.ctx.storage.put<Meta>("meta", { token, ip: o.ip, idleAt: Date.now() + IDLE_MS });
    await this.save({
      code: o.code,
      mode: o.mode,
      visibility: o.mode === "local" ? "private" : o.visibility,
      rules: o.rules,
      black: o.black ?? null,
      white: o.white ?? null,
      moves: [],
      status: "waiting",
      outcome: null,
      recordError: null,
      abortReason: null,
      rematch: [],
      online: [],
      spectators: 0,
      deadline: null,
      paused: null,
      abortAt: null,
      undone: false,
    });
    return { ok: true, token };
  }

  async info(): Promise<Pick<RoomState, "code" | "mode" | "visibility" | "status"> | null> {
    const s = await this.load();
    return s ? { code: s.code, mode: s.mode, visibility: s.visibility, status: s.status } : null;
  }

  /** 受け付けられない接続: いったんつないで理由を伝えてから閉じる(画面が理由を読めるように) */
  private reject(message: string): Response {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    server.send(JSON.stringify({ t: "closed", message } satisfies ServerMsg));
    server.close(4000, "rejected");
    return new Response(null, { status: 101, webSocket: client });
  }

  async fetch(request: Request): Promise<Response> {
    const state = await this.load();
    const meta = await this.loadMeta();
    if (!state || !meta) return this.reject("その部屋は見つかりません");
    const role = request.headers.get("x-role");
    let attachment: Attachment;
    let issued: string | null = null;

    if (role === "watch") {
      attachment = { role: "watch" };
    } else if (role === "control") {
      if (state.mode !== "local" || !meta.token || request.headers.get("x-token") !== meta.token)
        return this.reject("この対局を操作する権限がありません");
      if (state.status === "aborted") return this.reject(state.abortReason ?? "この対局は中止になりました");
      attachment = { role: "control" };
      // 同じ端末の対局は、操作する画面が1つだけ(古い画面は閉じる)
      for (const ws of this.sockets()) if ((ws.deserializeAttachment() as Attachment | null)?.role === "control") ws.close(4001, "replaced");
      if (state.status === "waiting") this.start(state);
    } else if (role === "play") {
      if (state.mode !== "online") return this.reject("この部屋には座れません");
      const seat = JSON.parse(request.headers.get("x-player") ?? "null") as Seat | null;
      if (!seat) return this.reject("アカウントが見つかりません");
      const mine: Color | null = state.black?.id === seat.id ? "black" : state.white?.id === seat.id ? "white" : null;
      if (mine) {
        // 座り直しは、その席の鍵を持つ画面だけ
        const want = meta.seats?.[mine];
        if (!want || request.headers.get("x-seat") !== want)
          return this.reject("この席には別の画面から入っています。観戦はできます");
      } else {
        if (state.status === "aborted") return this.reject(state.abortReason ?? "この部屋は閉じられました");
        if (state.status !== "waiting") return this.reject("先に別の人が対戦を始めました。観戦はできます");
        const color: Color = state.black ? "white" : "black";
        state[color] = seat;
        issued = randomToken();
        meta.seats = { ...meta.seats, [color]: issued };
        await this.ctx.storage.put("meta", meta);
        if (state.black && state.white) this.start(state);
      }
      attachment = { role: "play", playerId: seat.id };
    } else {
      return this.reject("入り方が不正です");
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ ...attachment, since: Date.now() });
    if (issued) server.send(JSON.stringify({ t: "seat", token: issued } satisfies ServerMsg));
    await this.presenceChanged(state);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 対局を始める(両方の席が埋まったとき・同じ端末の画面がつないだとき) */
  private start(state: RoomState) {
    state.status = "playing";
    state.moves = [];
    state.outcome = null;
    state.recordError = null;
    state.rematch = [];
    state.undone = false;
    state.paused = null;
    state.abortAt = null;
    state.deadline = state.rules.time ? Date.now() + state.rules.time * 1000 : null;
  }

  /** 生きている接続。画面は25秒ごとに ping を送るので、150秒以上返事のない接続は切れたものとみなす(裏のタブは1分に1回ほどに間引かれるため余裕をみる) */
  private sockets(except?: WebSocket) {
    const now = Date.now();
    return this.ctx.getWebSockets().filter((ws) => {
      if (ws === except || ws.readyState !== WebSocket.OPEN) return false;
      const a = ws.deserializeAttachment() as Attachment | null;
      const last = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? a?.since ?? now;
      return now - last < STALE_SOCKET_MS;
    });
  }

  private colorFor(state: RoomState, ws: WebSocket): Color | "both" | "spectator" {
    const a = ws.deserializeAttachment() as Attachment | null;
    if (a?.role === "control") return "both";
    if (a?.role === "play" && state.black?.id === a.playerId) return "black";
    if (a?.role === "play" && state.white?.id === a.playerId) return "white";
    return "spectator";
  }

  /** 誰がつながっているかを数え直し、時計の一時停止・中止の予定・一覧への掲載を整える */
  private async presenceChanged(state: RoomState, closing?: WebSocket) {
    const sockets = this.sockets(closing);
    const online = new Set<Color>();
    let spectators = 0;
    for (const ws of sockets) {
      const c = this.colorFor(state, ws);
      if (c === "both") {
        online.add("black");
        online.add("white");
      } else if (c === "spectator") spectators++;
      else online.add(c);
    }
    state.online = [...online];
    state.spectators = spectators;
    const now = Date.now();
    if (state.status === "playing") {
      if (online.size === 2) {
        if (state.paused !== null) state.deadline = now + state.paused;
        state.paused = null;
        state.abortAt = null;
      } else {
        // 切断中は時計を止め、3分戻らなければ中止
        if (state.deadline !== null) state.paused = Math.max(0, state.deadline - now);
        state.deadline = null;
        state.abortAt ??= now + ABANDON_MS;
      }
    } else if (state.status === "waiting" && state.mode === "online") {
      state.abortAt = online.size ? null : (state.abortAt ?? now + ABANDON_MS);
    }
    await this.save(state);
    this.broadcast(state, closing);
    await this.syncLobby(state);
  }

  private broadcast(state: RoomState, except?: WebSocket) {
    const now = Date.now();
    for (const ws of this.sockets(except)) {
      const msg: ServerMsg = { t: "state", state, you: this.colorFor(state, ws), now };
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // 切れかけの接続は無視
      }
    }
  }

  /** ロビーの一覧: 公開で相手を待っている部屋(待つ人がつながっているときだけ)と、対局中の部屋(すべて) */
  private async syncLobby(state: RoomState) {
    let summary: RoomSummary | null = null;
    const listed =
      state.status === "playing" ||
      (state.status === "waiting" && state.mode === "online" && state.visibility === "public" && state.online.length > 0);
    if (listed) {
      summary = {
        code: state.code,
        mode: state.mode,
        visibility: state.visibility,
        rules: state.rules,
        black: state.black,
        white: state.white,
        status: state.status as "waiting" | "playing",
        moves: state.moves.length,
        spectators: state.spectators,
        updatedAt: Date.now(),
      };
    }
    const key = summary ? JSON.stringify({ ...summary, updatedAt: 0 }) : "";
    if (key === this.lastSummary) return;
    this.lastSummary = key;
    const lobby = this.env.LOBBY.getByName("main");
    try {
      if (summary) await lobby.upsert(summary);
      else await lobby.remove(state.code);
    } catch (e) {
      console.error("lobby sync failed", e);
    }
  }

  private sendError(ws: WebSocket, message: string) {
    ws.send(JSON.stringify({ t: "error", message } satisfies ServerMsg));
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const state = await this.load();
    if (!state || typeof raw !== "string" || raw.length > 200) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const me = this.colorFor(state, ws);
    if (me === "spectator") return this.sendError(ws, "観戦中は打てません");
    const turn = colorOf(state.moves.length);
    const now = Date.now();

    if (msg.t === "leave") {
      const who = me === "both" ? "" : `${state[me]?.name ?? ""}さんが`;
      if (state.status === "playing") await this.abort(state, `${who}対局をやめたので、記録せずに中止しました`);
      else if (state.status === "waiting") await this.abort(state, "部屋を閉じました");
      ws.close(1000, "left");
      return;
    }

    if (msg.t === "move") {
      if (state.status !== "playing") return;
      if (state.deadline !== null && now > state.deadline) return this.timeout(state);
      if (state.paused !== null) return this.sendError(ws, "相手の接続が切れています。戻るのを待っています");
      if (me !== "both" && me !== turn) return this.sendError(ws, "相手の番です");
      const { x, y } = msg;
      const board = boardOf(state.moves);
      const bad = illegalReason(board, x, y, turn, state.rules);
      if (bad) return this.sendError(ws, bad);
      board[y * SIZE + x] = turn === "black" ? 1 : 2;
      state.moves.push([x, y] as Move);
      state.undone = false;
      if (findLine(board, x, y, state.rules.renju) || state.moves.length >= SIZE * SIZE) return this.finish(state);
      state.deadline = state.rules.time ? now + state.rules.time * 1000 : null;
      await this.save(state);
      this.broadcast(state);
      return this.syncLobby(state);
    }

    if (msg.t === "undo") {
      if (state.status !== "playing" || me !== "both") return;
      if (!state.moves.length || state.undone) return this.sendError(ws, "待ったは続けて使えません");
      state.moves.pop();
      state.undone = true;
      state.deadline = state.rules.time ? now + state.rules.time * 1000 : null;
      await this.save(state);
      this.broadcast(state);
      return this.syncLobby(state);
    }

    if (msg.t === "resign") {
      if (state.status !== "playing") return;
      if (state.moves.length < MIN_RESIGN_MOVES)
        return this.sendError(ws, `投了は${MIN_RESIGN_MOVES}手目以降からできます`);
      return this.finish(state, { reason: "resign", loser: me === "both" ? turn : me });
    }

    if (msg.t === "rematch") {
      if (state.status !== "done") return;
      if (me === "both") state.rematch = ["black", "white"];
      else if (!state.rematch.includes(me)) state.rematch.push(me);
      if (state.rematch.length === 2) {
        // 先手と後手を入れ替えて、もう一局
        [state.black, state.white] = [state.white, state.black];
        const meta = (await this.loadMeta())!;
        meta.seats = { black: meta.seats?.white, white: meta.seats?.black };
        await this.ctx.storage.put("meta", meta);
        this.start(state);
        // 入れ替えた直後にどちらかが切れていれば、時計を止める
        return this.presenceChanged(state);
      }
      await this.save(state);
      return this.broadcast(state);
    }
  }

  /** 時間切れ: 手番の側の負け。ただし早すぎる時間切れは水増しを防ぐため記録しない */
  private async timeout(state: RoomState) {
    const loser = colorOf(state.moves.length);
    if (state.moves.length < MIN_RESIGN_MOVES) {
      const name = state[loser]?.name ?? "";
      return this.abort(state, `${name}さんの時間切れ。${MIN_RESIGN_MOVES}手目より前なので記録せずに終わりました`);
    }
    return this.finish(state, { reason: "timeout", loser });
  }

  private async abort(state: RoomState, reason: string) {
    state.status = "aborted";
    state.abortReason = reason;
    state.deadline = null;
    state.paused = null;
    state.abortAt = null;
    state.rematch = [];
    await this.save(state);
    this.broadcast(state);
    await this.syncLobby(state);
  }

  private async finish(state: RoomState, ended?: { reason: "resign" | "timeout"; loser: Color }) {
    state.status = "done";
    state.rematch = [];
    state.deadline = null;
    state.paused = null;
    state.abortAt = null;
    state.recordError = null;
    await this.save(state); // 記録中に次の手が入らないよう、先に終局にする
    this.broadcast(state);
    await this.syncLobby(state);
    const meta = (await this.loadMeta())!;
    try {
      if (state.mode === "local" && !(await hit(this.env.DB, `match:${meta.ip}`, LOCAL_RECORD_LIMIT)))
        throw new Error("記録が多すぎます。10分ほど待ってください(この対局は記録されていません)");
      const outcome = await recordMatch(this.env.DB, {
        blackId: state.black!.id,
        whiteId: state.white!.id,
        moves: state.moves,
        rules: state.rules,
        ended,
        mode: state.mode,
      });
      state.black!.rating = outcome.black.after;
      state.white!.rating = outcome.white.after;
      state.outcome = outcome;
    } catch (e) {
      console.error("recordMatch failed", e);
      state.recordError = e instanceof Error && /[ぁ-んァ-ン一-龠]/.test(e.message) ? e.message : "結果を記録できませんでした";
    }
    await this.save(state);
    this.broadcast(state);
  }

  async alarm() {
    const state = await this.load();
    const meta = await this.loadMeta();
    if (!state || !meta) return;
    const now = Date.now() + 50; // アラームが少し早く来ても判定できるように
    if (meta.idleAt <= now) {
      for (const ws of this.ctx.getWebSockets()) ws.close(1000, "room expired");
      try {
        await this.env.LOBBY.getByName("main").remove(state.code);
      } catch {
        // ロビー側も古い項目は自分で消す
      }
      await this.ctx.storage.deleteAll();
      return;
    }
    if (state.status === "playing" && state.deadline !== null && state.deadline <= now) return this.timeout(state);
    if (state.abortAt !== null && state.abortAt <= now) {
      if (state.status === "playing") {
        const gone = (["black", "white"] as Color[]).filter((c) => !state.online.includes(c));
        const who = state.mode === "local" || gone.length !== 1 ? "" : `${state[gone[0]]?.name ?? ""}さんの`;
        return this.abort(state, `${who}接続が切れて3分たったので、記録せずに中止しました`);
      }
      if (state.status === "waiting") return this.abort(state, "相手を待っている人の接続が切れたので、部屋を閉じました");
    }
    await this.save(state); // 次のアラームを入れ直す
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      // 既に閉じている
    }
    const state = await this.load();
    if (state) await this.presenceChanged(state, ws);
  }

  async webSocketError(ws: WebSocket) {
    const state = await this.load();
    if (state) await this.presenceChanged(state, ws);
  }
}
