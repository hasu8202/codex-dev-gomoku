# 五目並べ(友達限定) — プロジェクト固有のルール

共通の方針は `C:/Users/kkth8/source/CodexProjects/AGENTS.md`(Codex では `~/.codex/AGENTS.md`)に従う。ここにはこのプロジェクト固有のことだけを書く。

- ユーザーはアイデアを伝えるだけにしたい。技術選定・実装・検証・コミットはAIが進める。質問するのは、ユーザーにしか決められないこと(公開範囲、有料サービス、アカウント、実機や見た目の最終確認)だけにする。
- README.md の「現在の状態」と「次のチャットへの引き継ぎ」を作業のたびに更新し、Codex と Claude のどちらでも続きから再開できるようにする。
- コマンド・構成・注意点が変わったら、このファイルも同じ作業の中で更新する。
- 秘密情報(合言葉・署名鍵)は手元では `.dev.vars`、本番では `wrangler secret` に置き、コミットしない。変数名は `.dev.vars.example`。

## 構成

- 画面: Vite + React + TypeScript(`src/`)。サーバー: Cloudflare Workers(`worker/`)+ D1(`migrations/`)+ Durable Objects(`worker/room.ts`、オンライン対局の部屋)。`@cloudflare/vite-plugin` で1つの開発サーバーにまとまる。
- 共通ロジック(勝敗判定・Elo レート・ユウタ判定・通信の型)は `shared/`。画面とサーバーの両方が使うので、ここを変えたらテストを足す。
- 友達限定: 合言葉(secret `GATE_PASSPHRASE`)を通ると、署名付き Cookie(secret `SESSION_SECRET`、30日)が付く。`/api/*` と WebSocket はすべてこれを要求。画面のファイル自体は誰でも取得できる(データは無い)。
- 回数制限(`gate_attempts` 表を共用、10分枠): 合言葉は接続元ごと10回+全体の「間違い」100回(全体の枠は接続元の制限を通った試行が1つの SQL で確保し、正解なら返す。1か所の連打で全員は締め出されず、同時送信でも上限を越えない、1か所の連打で全員は締め出されない。Cookie 済みの人は影響なし)、同じ端末の対局記録は接続元ごと20回。IPv6 は /64 にまとめて数える(`shared/net.ts`)。投了は6手目以降だけ記録する(`MIN_RESIGN_MOVES`)
- 対局結果はサーバーが手順を再生して確かめてから記録する(同じ端末: `POST /api/matches`、オンライン: 部屋の Durable Object が直接 D1 へ)。
- ユウタ演出: `shared/yuta.ts` の `isYuta` が真の名前の手番だけ `<html data-abyss="on">` になり、`src/components/Abyss.tsx`(深海の canvas)と `Kajika.tsx`(自作SVGのニュウドウカジカ)が出る。色は `src/styles.css` の `:root[data-abyss="on"]`。
- 公開先(予定): `gomoku.hasu-labs.com`(Cloudflare の hasu-labs.com と同じアカウント、`wrangler.jsonc` の routes に custom_domain を足す)。hasu-labs.com 本体(静的サイト)とは別。

## 必要な道具

- Node 26 / npm 12(npm 12 はインストール処理を止めるため、`workerd` と `esbuild` は `npm install-scripts approve` で許可済み)
- wrangler 4.165(ログイン済みのアカウントで D1・Workers を使う)

## コマンド

- 一括検証: `pwsh -NoProfile -File scripts/codex-verify.ps1`(typecheck → lint → test → build)
- 初回だけ: `.dev.vars.example` を `.dev.vars` にコピーして値を入れ、`npm run db:local`(手元 D1 にテーブルを作る)
- 開発: `npm run dev`(http://localhost:5291 、`.claude/launch.json` の `gomoku-dev`)。`worker/` や `shared/` を変えたのにサーバーの動きが古いままなら、開発サーバーを再起動する
- 本番形式の確認: `npm run build` → `npm run preview`(http://localhost:5292 、`public/_headers` の CSP も効く)
- `wrangler.jsonc` を変えたら `npm run types`(`worker/worker-configuration.d.ts` を作り直す)
- 公開: `npm run db:remote` → `npm run deploy`(公開は本人の確認をとってから)

## 共有Vault

- 共有Vault(Obsidian互換、Claude Code と Codex で共用): `C:\Users\kkth8\Desktop\AI-DataBase\AI_DataBase`
- 作業開始時に、Vault の `projects/gomoku.md` と `shared/context.md` を読む。
- 作業の区切りで `projects/gomoku.md` の「現在の状態」と「直近の決定事項」を更新する(frontmatter の date を更新し、author は claude-code か codex)。重要な決定は `decisions/` に1件1ファイルで残す。
- APIキー・パスワード・トークン・`.dev.vars` の中身などの秘密情報は Vault に書かない。
