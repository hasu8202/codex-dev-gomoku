// API の入口。画面(静的ファイル)は Workers の静的アセットが返し、/api/* だけがここに来る
import { clientIp, countAttempt, countFailure, hasPassed, hit, issueCookie, passphraseMatches } from "./auth";
import { cleanName, createPlayer, getPlayer, HttpError, listPlayers, recordMatch } from "./db";

export { Room } from "./room";

const json = (data: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...init.headers },
  });

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 読み間違えやすい I O 0 1 を除く
const randomCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => ROOM_ALPHABET[b % ROOM_ALPHABET.length]).join("");
};
const ROOM_RE = /^[A-HJ-NP-Z2-9]{4}$/;

async function body(request: Request): Promise<Record<string, unknown>> {
  if (Number(request.headers.get("content-length") ?? 0) > 16_000) throw new HttpError(413, "送信内容が大きすぎます");
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "送信内容を読み取れません");
  }
}

/** 同じサイトからの書き込みだけ受け付ける(他サイトからの送信を防ぐ) */
function sameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  const upgrading = request.headers.get("Upgrade") === "websocket";
  if ((method !== "GET" || upgrading) && !sameOrigin(request)) throw new HttpError(403, "このサイトからの操作ではありません");

  if (path === "/api/session" && method === "GET") {
    return json({ passed: await hasPassed(request, env) });
  }

  if (path === "/api/gate" && method === "POST") {
    if (!(await countAttempt(env.DB, clientIp(request, env))))
      throw new HttpError(429, "試行回数が多すぎます。10分ほど待ってから入力してください");
    const { passphrase } = await body(request);
    if (typeof passphrase !== "string" || passphrase.length > 200 || !(await passphraseMatches(passphrase, env.GATE_PASSPHRASE))) {
      await countFailure(env.DB);
      throw new HttpError(401, "合言葉が違います");
    }
    return json({ passed: true }, { headers: { "set-cookie": await issueCookie(env, url.protocol === "https:") } });
  }

  // ここから先は合言葉を通った人だけ
  if (!(await hasPassed(request, env))) throw new HttpError(401, "合言葉を入力してください");

  if (path === "/api/players" && method === "GET") {
    return json({ players: await listPlayers(env.DB) });
  }

  if (path === "/api/players" && method === "POST") {
    const name = cleanName((await body(request)).name);
    if (!name) throw new HttpError(400, "名前は1〜16文字で入力してください");
    return json(await createPlayer(env.DB, name));
  }

  if (path === "/api/matches" && method === "POST") {
    if (!(await hit(env.DB, `match:${clientIp(request, env)}`, 20)))
      throw new HttpError(429, "記録が多すぎます。10分ほど待ってください");
    const b = await body(request);
    const outcome = await recordMatch(env.DB, {
      blackId: b.blackId as string,
      whiteId: b.whiteId as string,
      moves: b.moves as [number, number][],
      resigned: b.resigned as "black" | "white" | undefined,
      mode: "local",
    });
    return json({ outcome });
  }

  if (path === "/api/rooms" && method === "POST") {
    for (let i = 0; i < 5; i++) {
      const code = randomCode();
      if (await env.ROOM.getByName(code).init(code)) return json({ code });
    }
    throw new HttpError(503, "部屋を作れませんでした。もう一度お試しください");
  }

  const room = path.match(/^\/api\/rooms\/([^/]+)(\/ws)?$/);
  if (room && method === "GET") {
    const code = room[1].toUpperCase();
    if (!ROOM_RE.test(code)) throw new HttpError(404, "その部屋コードは見つかりません");
    const stub = env.ROOM.getByName(code);
    if (!room[2]) {
      if (!(await stub.exists())) throw new HttpError(404, "その部屋コードは見つかりません");
      return json({ code });
    }
    if (request.headers.get("Upgrade") !== "websocket") throw new HttpError(426, "WebSocket で接続してください");
    const player = await getPlayer(env.DB, url.searchParams.get("player") ?? "");
    if (!player) throw new HttpError(404, "アカウントが見つかりません");
    const headers = new Headers(request.headers);
    headers.set("x-player", JSON.stringify({ id: player.id, name: player.name, rating: player.rating }));
    return stub.fetch(new Request(request, { headers }));
  }

  throw new HttpError(404, "見つかりません");
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, { status: e.status });
      console.error(e);
      return json({ error: "サーバーで問題が起きました" }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
