// Elo レート。初期1500、10戦までは K=40(早く実力に寄せる)、以降 K=24
export const INITIAL_RATING = 1500;

export const kFactor = (games: number) => (games < 10 ? 40 : 24);

export const expected = (ra: number, rb: number) => 1 / (1 + 10 ** ((rb - ra) / 400));

/** scoreA: 1=Aの勝ち 0.5=引き分け 0=Aの負け。返り値は四捨五入した新しいレート */
export function updateRatings(
  a: { rating: number; games: number },
  b: { rating: number; games: number },
  scoreA: 0 | 0.5 | 1,
): [number, number] {
  const ea = expected(a.rating, b.rating);
  const na = a.rating + kFactor(a.games) * (scoreA - ea);
  const nb = b.rating + kFactor(b.games) * (1 - scoreA - (1 - ea));
  return [Math.round(na), Math.round(nb)];
}

export const winRate = (wins: number, games: number) => (games ? wins / games : 0);
