import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api";

export function Gate({ onPassed }: { onPassed: () => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api.gate(value);
      onPassed();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "確認できませんでした");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gate">
      <form className="gate-card" onSubmit={submit}>
        <div className="gate-mark" aria-hidden>
          <span className="stone stone-black" />
          <span className="stone stone-white" />
        </div>
        <h1>五目並べ</h1>
        <p>友達どうしの対局場です。教えてもらった合言葉を入れてください。</p>
        <label className="field">
          <span>合言葉</span>
          <input
            type="password"
            autoComplete="current-password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            maxLength={200}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary" disabled={busy || !value.trim()}>
          {busy ? "確認しています" : "入る"}
        </button>
      </form>
    </div>
  );
}
