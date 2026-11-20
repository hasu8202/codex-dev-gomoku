// ロビー(全体で1つ): 公開の待機中の部屋と、行われている対局の一覧。開いている画面へリアルタイムに配る
import { DurableObject } from "cloudflare:workers";
import type { LobbyMsg, RoomSummary } from "../shared/protocol";

/** 部屋から知らせが来ないまま、この時間がたった項目は古いとみなして消す */
const STALE_MS = 12 * 60 * 60 * 1000;

export class Lobby extends DurableObject<Env> {
  private rooms: Map<string, RoomSummary> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private async all(): Promise<Map<string, RoomSummary>> {
    if (this.rooms) return this.rooms;
    const stored = await this.ctx.storage.list<RoomSummary>({ prefix: "r:" });
    const rooms = new Map([...stored].map(([k, v]) => [k.slice(2), v]));
    this.rooms = rooms;
    return rooms;
  }

  private async snapshot(): Promise<LobbyMsg> {
    const rooms = await this.all();
    const now = Date.now();
    for (const [code, r] of rooms) {
      if (now - r.updatedAt > STALE_MS) {
        rooms.delete(code);
        await this.ctx.storage.delete(`r:${code}`);
      }
    }
    const list = [...rooms.values()];
    return {
      t: "lobby",
      waiting: list.filter((r) => r.status === "waiting").sort((a, b) => a.updatedAt - b.updatedAt),
      games: list.filter((r) => r.status === "playing").sort((a, b) => b.spectators - a.spectators || a.updatedAt - b.updatedAt),
    };
  }

  private async broadcast() {
    const msg = JSON.stringify(await this.snapshot());
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(msg);
      } catch {
        // 切れかけの接続は無視
      }
    }
  }

  /** 部屋から: 一覧に載せる(載せ直す) */
  async upsert(summary: RoomSummary): Promise<void> {
    const rooms = await this.all();
    rooms.set(summary.code, summary);
    await this.ctx.storage.put(`r:${summary.code}`, summary);
    await this.broadcast();
  }

  /** 部屋から: 一覧から消す */
  async remove(code: string): Promise<void> {
    const rooms = await this.all();
    if (!rooms.delete(code)) return;
    await this.ctx.storage.delete(`r:${code}`);
    await this.broadcast();
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify(await this.snapshot()));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage() {
    // 画面からは ping だけ(自動で返す)
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      // 既に閉じている
    }
  }
}
