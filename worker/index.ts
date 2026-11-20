// API の入口。画面(静的ファイル)は Workers の静的アセットが返し、/api/* だけがここに来る
import { cleanRules } from "../shared/rules";
import {
  clearAdminCookie,
  clientIp,
  countAttempt,
  hasPassed,
  hit,
  isAdmin,
  issueAdminCookie,
  issueCookie,
  passphraseMatches,
  refundAttempt,
} from "./auth";
import {
  cleanName,
  createPlayer,
  deletePlayer,
  getMatch,
  getPlayer,
  HttpError,
  listMatches,
  listPlayers,
  mergePlayers,
  renamePlayer,
} from "./db";

export { Lobby } from "./lobby";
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
const ID_RE = /^[0-9a-f-]{36}$/;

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

const wantWebSocket = (request: Request) => {
  if (request.headers.get("Upgrade") !== "websocket") throw new HttpError(426, "WebSocket で接続してください");
};

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const secure = url.protocol === "https:";

  const upgrading = request.headers.get("Upgrade") === "websocket";
  if ((method !== "GET" || upgrading) && !sameOrigin(request)) throw new HttpError(403, "このサイトからの操作ではありません");

  if (path === "/api/session" && method === "GET") {
    return json({ passed: await hasPassed(request, env) });
  }

  if (path === "/api/gate" && method === "POST") {
    if (!(await countAttempt(env.DB, clientIp(request, env))))
      throw new HttpError(429, "試行回数が多すぎます。10分ほど待ってから入力してください");
    const { passphrase } = await body(request);
    if (typeof passphrase !== "string" || passphrase.length > 200 || !(await passphraseMatches(passphrase, env.GATE_PASSPHRASE)))
      throw new HttpError(401, "合言葉が違います");
    await refundAttempt(env.DB);
    return json({ passed: true }, { headers: { "set-cookie": await issueCookie(env, secure) } });
  }

  // ここから先は合言葉を通った人だけ
  if (!(await hasPassed(request, env))) throw new HttpError(401, "合言葉を入力してください");

  if (path.startsWith("/api/admin/")) return admin(request, env, path, method, secure);

  if (path === "/api/players" && method === "GET") {
    return json({ players: await listPlayers(env.DB) });
  }

  if (path === "/api/players" && method === "POST") {
    const name = cleanName((await body(request)).name);
    if (!name) throw new HttpError(400, "名前は1〜16文字で入力してください");
    return json(await createPlayer(env.DB, name));
  }

  const playerMatches = path.match(/^\/api\/players\/([^/]+)\/matches$/);
  if (playerMatches && method === "GET") {
    if (!ID_RE.test(playerMatches[1])) throw new HttpError(404, "アカウントが見つかりません");
    return json({ matches: await listMatches(env.DB, playerMatches[1]) });
  }

  const match = path.match(/^\/api\/matches\/([^/]+)$/);
  if (match && method === "GET") {
    const m = ID_RE.test(match[1]) ? await getMatch(env.DB, match[1]) : null;
    if (!m) throw new HttpError(404, "その対局は見つかりません");
    return json({ match: m });
  }

  if (path === "/api/lobby/ws" && method === "GET") {
    wantWebSocket(request);
    return env.LOBBY.getByName("main").fetch(request);
  }

  if (path === "/api/rooms" && method === "POST") {
    const ip = clientIp(request, env);
    if (!(await hit(env.DB, `room:${ip}`, 40))) throw new HttpError(429, "部屋を作りすぎです。10分ほど待ってください");
    const b = await body(request);
    const rules = cleanRules(b.rules);
    if (!rules) throw new HttpError(400, "持ち時間か禁じ手の設定が不正です");
    const mode = b.mode === "local" ? "local" : "online";
    const visibility = b.visibility === "public" ? "public" : "private";
    let seats = {};
    if (mode === "local") {
      if (typeof b.blackId !== "string" || typeof b.whiteId !== "string" || b.blackId === b.whiteId)
        throw new HttpError(400, "黒と白に別のアカウントを選んでください");
      const [black, white] = await Promise.all([getPlayer(env.DB, b.blackId), getPlayer(env.DB, b.whiteId)]);
      if (!black || !white) throw new HttpError(404, "アカウントが見つかりません");
      const seat = (p: typeof black) => ({ id: p.id, name: p.name, rating: p.rating });
      seats = { black: seat(black), white: seat(white) };
    }
    for (let i = 0; i < 5; i++) {
      const code = randomCode();
      const r = await env.ROOM.getByName(code).init({ code, mode, visibility, rules, ip, ...seats });
      if (r.ok) return json({ code, token: r.token });
    }
    throw new HttpError(503, "部屋を作れませんでした。もう一度お試しください");
  }

  const room = path.match(/^\/api\/rooms\/([^/]+)(\/ws)?$/);
  if (room && method === "GET") {
    const code = room[1].toUpperCase();
    if (!ROOM_RE.test(code)) throw new HttpError(404, "その部屋コードは見つかりません");
    const stub = env.ROOM.getByName(code);
    if (!room[2]) {
      const info = await stub.info();
      if (!info) throw new HttpError(404, "その部屋コードは見つかりません");
      return json(info);
    }
    wantWebSocket(request);
    const role = url.searchParams.get("role");
    const headers = new Headers(request.headers);
    if (role === "play") {
      const player = await getPlayer(env.DB, url.searchParams.get("player") ?? "");
      if (!player) throw new HttpError(404, "アカウントが見つかりません");
      headers.set("x-player", JSON.stringify({ id: player.id, name: player.name, rating: player.rating }));
      headers.set("x-seat", url.searchParams.get("seat") ?? "");
    } else if (role === "control") {
      headers.set("x-token", url.searchParams.get("token") ?? "");
    } else if (role !== "watch") {
      throw new HttpError(400, "入り方が不正です");
    }
    headers.set("x-role", role);
    return stub.fetch(new Request(request, { headers }));
  }

  throw new HttpError(404, "見つかりません");
}

/** 管理者の操作(アカウントの整理)。パスワードはサーバーだけが知っている */
async function admin(request: Request, env: Env, path: string, method: string, secure: boolean): Promise<Response> {
  if (path === "/api/admin/session" && method === "GET") return json({ admin: await isAdmin(request, env) });

  if (path === "/api/admin/login" && method === "POST") {
    if (!(await hit(env.DB, `admin:${clientIp(request, env)}`, 5)))
      throw new HttpError(429, "試行回数が多すぎます。10分ほど待ってから入力してください");
    const { password } = await body(request);
    if (typeof password !== "string" || password.length > 200 || !(await passphraseMatches(password, env.ADMIN_PASSWORD)))
      throw new HttpError(401, "パスワードが違います");
    return json({ admin: true }, { headers: { "set-cookie": await issueAdminCookie(env, secure) } });
  }

  if (path === "/api/admin/logout" && method === "POST") {
    return json({ admin: false }, { headers: { "set-cookie": clearAdminCookie(secure) } });
  }

  if (!(await isAdmin(request, env))) throw new HttpError(403, "管理者のパスワードを入力してください");

  const one = path.match(/^\/api\/admin\/players\/([^/]+)\/(rename|delete)$/);
  if (one && method === "POST") {
    const [, id, action] = one;
    if (action === "rename") {
      const name = cleanName((await body(request)).name);
      if (!name) throw new HttpError(400, "名前は1〜16文字で入力してください");
      await renamePlayer(env.DB, id, name);
    } else {
      await deletePlayer(env.DB, id);
    }
    return json({ players: await listPlayers(env.DB) });
  }

  if (path === "/api/admin/merge" && method === "POST") {
    const b = await body(request);
    if (typeof b.keepId !== "string" || typeof b.removeId !== "string") throw new HttpError(400, "アカウントの指定が不正です");
    await mergePlayers(env.DB, b.keepId, b.removeId);
    return json({ players: await listPlayers(env.DB) });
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
