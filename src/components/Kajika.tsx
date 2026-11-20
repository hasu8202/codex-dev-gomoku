// 自作のニュウドウカジカ。画面の下を漂い、目でポインターを追い、石が置かれるとぷるんと揺れる
import { useEffect, useRef, useState } from "react";

export function Kajika({ pulse }: { pulse: number }) {
  const root = useRef<HTMLDivElement>(null);
  const [eye, setEye] = useState({ x: 0, y: 0 });
  const [poked, setPoked] = useState(0);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const el = root.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width * 0.42);
      const dy = e.clientY - (r.top + r.height * 0.4);
      const d = Math.hypot(dx, dy) || 1;
      setEye({ x: (dx / d) * 2.6, y: (dy / d) * 2.2 });
    };
    addEventListener("pointermove", onMove);
    return () => removeEventListener("pointermove", onMove);
  }, []);

  return (
    <div className="kajika-drift" ref={root}>
      <div key={`${pulse}-${poked}`} className="kajika-wobble">
        <svg
          className="kajika"
          viewBox="0 0 240 170"
          role="img"
          aria-label="ニュウドウカジカ"
          onPointerDown={() => setPoked((n) => n + 1)}
        >
          <defs>
            <radialGradient id="kj-body" cx="40%" cy="35%" r="75%">
              <stop offset="0" stopColor="#ffe0e6" />
              <stop offset="0.55" stopColor="#f4b0bf" />
              <stop offset="1" stopColor="#c77d94" />
            </radialGradient>
            <radialGradient id="kj-nose" cx="40%" cy="30%" r="80%">
              <stop offset="0" stopColor="#ffd6de" />
              <stop offset="1" stopColor="#df8fa4" />
            </radialGradient>
            <filter id="kj-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="6" />
            </filter>
          </defs>
          {/* うっすら光る輪郭 */}
          <ellipse cx="105" cy="92" rx="92" ry="62" fill="#ff7fd0" opacity="0.28" filter="url(#kj-glow)" />
          {/* 尾 */}
          <path d="M168 86 C196 70 214 64 230 58 C226 78 226 98 232 118 C212 112 194 106 170 104 Z" fill="#e59bb0" opacity="0.85" />
          {/* 胸びれ */}
          <path d="M120 118 C134 132 150 138 164 136 C154 124 142 114 128 110 Z" fill="#f7c4cf" opacity="0.75" />
          {/* 体: たるんだ頭 */}
          <path
            d="M32 92 C22 52 58 22 104 24 C146 26 176 50 178 84 C180 116 152 140 110 142 C64 144 40 124 32 92 Z"
            fill="url(#kj-body)"
          />
          {/* ほおのたるみ */}
          <path d="M40 104 C46 128 70 140 96 140" stroke="#c97a92" strokeWidth="2.5" fill="none" opacity="0.5" strokeLinecap="round" />
          <path d="M150 116 C142 130 128 138 112 141" stroke="#c97a92" strokeWidth="2" fill="none" opacity="0.4" strokeLinecap="round" />
          {/* 斑点 */}
          <g fill="#c97a92" opacity="0.35">
            <circle cx="132" cy="52" r="3" />
            <circle cx="146" cy="62" r="2.2" />
            <circle cx="70" cy="46" r="2.4" />
            <circle cx="150" cy="96" r="2" />
          </g>
          {/* 目 */}
          <g>
            <ellipse cx="74" cy="70" rx="9" ry="8" fill="#fff3f5" />
            <ellipse cx="120" cy="68" rx="9" ry="8" fill="#fff3f5" />
            <circle cx={74 + eye.x} cy={71 + eye.y} r="4.6" fill="#2a1830" />
            <circle cx={120 + eye.x} cy={69 + eye.y} r="4.6" fill="#2a1830" />
            <circle cx={72.5 + eye.x} cy={69 + eye.y} r="1.4" fill="#fff" />
            <circle cx={118.5 + eye.x} cy={67 + eye.y} r="1.4" fill="#fff" />
            {/* 眠たげなまぶた */}
            <path d="M64 66 C70 60 80 60 84 65" stroke="#c97a92" strokeWidth="2.5" fill="none" strokeLinecap="round" />
            <path d="M110 64 C116 58 126 58 130 63" stroke="#c97a92" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </g>
          {/* 垂れた鼻 */}
          <path className="kajika-nose" d="M86 78 C84 96 86 114 98 118 C110 120 114 104 110 80 C104 74 92 74 86 78 Z" fill="url(#kj-nose)" />
          {/* への字の口 */}
          <path d="M70 126 C82 116 112 116 128 126" stroke="#9c4f68" strokeWidth="3" fill="none" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}
