import { rateKey } from "../shared/net";
// 合言葉の確認と、通過済みを示す署名付き Cookie
const COOKIE = "gomoku_gate";
const MAX_AGE = 60 * 60 * 24 * 30; // 30日
const enc = new TextEncoder();

function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data))));
}

async function sha(s: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** ハッシュ同士を比べるので、長さや内容で時間が変わらない */
export async function passphraseMatches(input: string, expected: string | undefined): Promise<boolean> {
  if (!expected) return false;
  const norm = (s: string) => s.normalize("NFKC").trim();
  return sameBytes(await sha(norm(input)), await sha(norm(expected)));
}

export async function issueCookie(env: Env, secure: boolean): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const value = `${exp}.${await hmac(env.SESSION_SECRET, `gate:${exp}`)}`;
  return `${COOKIE}=${value}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export async function hasPassed(request: Request, env: Env): Promise<boolean> {
  if (!env.SESSION_SECRET) return false;
  const raw = request.headers.get("Cookie") ?? "";
  const m = raw.match(/(?:^|;\s*)gomoku_gate=(\d+)\.([A-Za-z0-9_-]+)/);
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > Date.now() / 1000)) return false;
  const want = await hmac(env.SESSION_SECRET, `gate:${exp}`);
  return sameBytes(enc.encode(want), enc.encode(m[2]));
}

const WINDOW = 10 * 60 * 1000;
const LIMIT = 10;

/** key の回数を10分の枠で1つ数え、limit 以内なら true(gate_attempts 表を共用) */
export async function hit(db: D1Database, key: string, limit: number): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(
      `INSERT INTO gate_attempts (ip, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT(ip) DO UPDATE SET
         count = CASE WHEN window_start < ?2 - ?3 THEN 1 ELSE count + 1 END,
         window_start = CASE WHEN window_start < ?2 - ?3 THEN ?2 ELSE window_start END
       RETURNING count`,
    )
    .bind(key, now, WINDOW)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= limit;
}

const GLOBAL_KEY = "gate-fail:*";
const GLOBAL_LIMIT = LIMIT * 10;

/** 合言葉の試行(1): 接続元ごとに10分10回まで。全体の失敗回数が上限に達していても止める */
export async function countAttempt(db: D1Database, ip: string): Promise<boolean> {
  if (!(await hit(db, `gate:${ip}`, LIMIT))) return false;
  const row = await db
    .prepare("SELECT count FROM gate_attempts WHERE ip = ? AND window_start >= ?")
    .bind(GLOBAL_KEY, Date.now() - WINDOW)
    .first<{ count: number }>();
  return (row?.count ?? 0) < GLOBAL_LIMIT;
}

/**
 * 合言葉の試行(2): 間違えたときだけ全体の失敗回数を数える(10分100回まで)。
 * 接続元ごとの制限を通った試行だけが数えられるので、1か所からの連打で全員が締め出されることはない
 */
export async function countFailure(db: D1Database): Promise<void> {
  await hit(db, GLOBAL_KEY, GLOBAL_LIMIT);
}

export const clientIp = (request: Request, env: Env) =>
  rateKey((env.ON_CLOUDFLARE === "1" && request.headers.get("cf-connecting-ip")) || "local");
