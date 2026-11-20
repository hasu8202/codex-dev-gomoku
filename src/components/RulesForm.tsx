// 対局前の設定: 持ち時間(なし/あり+1手の秒数)と禁じ手(なし/あり)
import { useState } from "react";
import { cleanRules, DEFAULT_RULES, TIME_MAX, TIME_MIN, TIME_PRESETS, type Rules } from "../../shared/rules";

const KEY = "gomoku.rules";

export function loadRules(): Rules {
  try {
    return cleanRules(JSON.parse(localStorage.getItem(KEY) ?? "null")) ?? DEFAULT_RULES;
  } catch {
    return DEFAULT_RULES;
  }
}

function saveRules(r: Rules) {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // 保存できない環境では毎回選ぶ
  }
}

export function RulesForm({ value, onChange }: { value: Rules; onChange: (r: Rules) => void }) {
  // 入力途中(空欄など)も扱えるよう、秒数は文字で持つ
  const [seconds, setSeconds] = useState(String(value.time ?? 30));
  const set = (r: Rules) => {
    saveRules(r);
    onChange(r);
  };
  const parsed = Number(seconds);
  const valid = Number.isInteger(parsed) && parsed >= TIME_MIN && parsed <= TIME_MAX;

  return (
    <fieldset className="rules">
      <legend>対局の設定</legend>
      <div className="rules-row">
        <span className="rules-label">持ち時間</span>
        <div className="seg" role="radiogroup" aria-label="持ち時間">
          <button type="button" role="radio" aria-checked={value.time === null} onClick={() => set({ ...value, time: null })}>
            なし
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={value.time !== null}
            onClick={() => set({ ...value, time: valid ? parsed : 30 })}
          >
            あり
          </button>
        </div>
      </div>
      {value.time !== null && (
        <div className="rules-row rules-time">
          <span className="rules-label">1手</span>
          <div className="time-input">
            <input
              type="number"
              inputMode="numeric"
              min={TIME_MIN}
              max={TIME_MAX}
              value={seconds}
              aria-label="1手の秒数"
              aria-invalid={!valid}
              onChange={(e) => {
                setSeconds(e.target.value);
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= TIME_MIN && n <= TIME_MAX) set({ ...value, time: n });
              }}
            />
            <span>秒</span>
          </div>
          <div className="presets">
            {TIME_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className="btn btn-chip"
                aria-pressed={value.time === p}
                onClick={() => {
                  setSeconds(String(p));
                  set({ ...value, time: p });
                }}
              >
                {p}秒
              </button>
            ))}
          </div>
          {!valid && (
            <p className="error rules-note">
              {TIME_MIN}〜{TIME_MAX}秒で入れてください
            </p>
          )}
          <p className="hint rules-note">時間内に打てなかった側の負けとして記録します。</p>
        </div>
      )}
      <div className="rules-row">
        <span className="rules-label">禁じ手</span>
        <div className="seg" role="radiogroup" aria-label="禁じ手">
          <button type="button" role="radio" aria-checked={!value.renju} onClick={() => set({ ...value, renju: false })}>
            なし
          </button>
          <button type="button" role="radio" aria-checked={value.renju} onClick={() => set({ ...value, renju: true })}>
            あり
          </button>
        </div>
      </div>
      {value.renju && <p className="hint rules-note">黒(先手)だけ、三三・四四・長連(6つ以上)が打てません。盤に×で出ます。</p>}
    </fieldset>
  );
}
