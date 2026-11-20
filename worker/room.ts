// オンライン対局の部屋(部屋コードごとに1つ)。手の正当性と勝敗はここで決め、結果を D1 に記録する
import { DurableObject } from "cloudflare:workers";
import { colorOf, emptyBoard, findLine, inside, MIN_RESIGN_MOVES, SIZE, stoneOf, type Color, type Move } from "../shared/game";
import type { ClientMsg, MatchOutcome, RoomState, Seat, ServerMsg } from "../shared/protocol";
import { recordMatch } from "./db";

type Attachment = { playerId: string };
const IDLE_MS = 24 * 60 * 60 * 1000; // 最後の操作から24時間で部屋を片付ける

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // 画面からの生存確認は、部屋を起こさずに返す
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private async load(): Promise<RoomState | undefined> {
    return this.ctx.storage.get<RoomState>("state");
  }

  private async save(state: RoomState) {
    await this.ctx.storage.put("state", state);
    await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
  }

  async alarm() {
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, "room expired");
    await this.ctx.storage.deleteAll();
  }

  /** 部屋を作る。既にあれば false */
  async init(code: string): Promise<boolean> {
    if (await this.load()) return false;
    await this.save({
      code,
      black: null,
      white: null,
      moves: [],
      status: "waiting",
      outcome: null,
      rematch: [],
      online: [],
    });
    return true;
  }

  async exists(): Promise<boolean> {
    return !!(await this.load());
  }

  async fetch(request: Request): Promise<Response> {
    const state = await this.load();
    if (!state) return new Response("room not found", { status: 404 });
    const seat = JSON.parse(request.headers.get("x-player") ?? "null") as Seat | null;
    if (!seat) return new Response("bad player", { status: 400 });

    // 席を決める: 既に座っていればその席、空いていれば座る、満席なら観戦
    if (state.black?.id !== seat.id && state.white?.id !== seat.id) {
      if (!state.black) state.black = seat;
      else if (!state.white) state.white = seat;
      if (state.black && state.white && state.status === "waiting") state.status = "playing";
      await this.save(state);
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId: seat.id } satisfies Attachment);
    // 接続直後に全員へ現在の状態を送る(acceptWebSocket 後なので自分も含まれる)
    this.broadcast(state);
    return new Response(null, { status: 101, webSocket: client });
  }

  private colorFor(state: RoomState, ws: WebSocket): Color | "spectator" {
    const a = ws.deserializeAttachment() as Attachment | null;
    if (a && state.black?.id === a.playerId) return "black";
    if (a && state.white?.id === a.playerId) return "white";
    return "spectator";
  }

  private broadcast(state: RoomState) {
    const sockets = this.ctx.getWebSockets();
    const online = new Set<Color>();
    for (const ws of sockets) {
      const c = this.colorFor(state, ws);
      if (c !== "spectator") online.add(c);
    }
    state.online = [...online];
    for (const ws of sockets) {
      const msg: ServerMsg = { t: "state", state, you: this.colorFor(state, ws) };
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // 切れかけの接続は無視
      }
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

    if (msg.t === "move") {
      if (state.status !== "playing") return;
      if (colorOf(state.moves.length) !== me) return this.sendError(ws, "相手の番です");
      const { x, y } = msg;
      if (!inside(x, y)) return;
      const board = emptyBoard();
      state.moves.forEach(([mx, my], i) => (board[my * SIZE + mx] = stoneOf(colorOf(i))));
      if (board[y * SIZE + x]) return this.sendError(ws, "そこには置けません");
      board[y * SIZE + x] = stoneOf(me);
      state.moves.push([x, y] as Move);
      const line = findLine(board, x, y);
      if (line || state.moves.length >= SIZE * SIZE) return this.finish(state);
      await this.save(state);
      return this.broadcast(state);
    }

    if (msg.t === "resign") {
      if (state.status !== "playing") return;
      if (state.moves.length < MIN_RESIGN_MOVES)
        return this.sendError(ws, `投了は${MIN_RESIGN_MOVES}手目以降からできます`);
      return this.finish(state, me);
    }

    if (msg.t === "rematch") {
      if (state.status !== "done") return;
      if (!state.rematch.includes(me)) state.rematch.push(me);
      if (state.rematch.length === 2) {
        // 先手と後手を入れ替えて、もう一局
        [state.black, state.white] = [state.white, state.black];
        state.moves = [];
        state.outcome = null;
        state.rematch = [];
        state.status = "playing";
      }
      await this.save(state);
      return this.broadcast(state);
    }
  }

  private async finish(state: RoomState, resigned?: Color) {
    state.status = "done";
    state.rematch = [];
    await this.save(state); // 記録中に次の手が入らないよう、先に終局にする
    this.broadcast(state);
    let outcome: MatchOutcome;
    try {
      outcome = await recordMatch(this.env.DB, {
        blackId: state.black!.id,
        whiteId: state.white!.id,
        moves: state.moves,
        resigned,
        mode: "online",
      });
      state.black!.rating = outcome.black.after;
      state.white!.rating = outcome.white.after;
    } catch (e) {
      console.error("recordMatch failed", e);
      return;
    }
    state.outcome = outcome;
    await this.save(state);
    this.broadcast(state);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      // 既に閉じている
    }
    const state = await this.load();
    if (state) this.broadcast(state);
  }
}
