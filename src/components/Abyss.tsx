// ユウタの番だけ出る深海の演出: 漂うマリンスノー・発光プランクトン・泡・ニュウドウカジカ
import { useEffect, useRef, useState } from "react";
import { Kajika } from "./Kajika";

type Mote = { x: number; y: number; r: number; vx: number; vy: number; hue: number; glow: number; tw: number };
type Bubble = { x: number; y: number; r: number; vy: number; wob: number };

export function Abyss({ active, pulse }: { active: boolean; pulse: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef({ x: -999, y: -999 });
  const burst = useRef(0);
  const [mounted, setMounted] = useState(active);

  // 消えるときはフェードを待ってから止める
  useEffect(() => {
    if (active) setMounted(true);
    else {
      const t = setTimeout(() => setMounted(false), 900);
      return () => clearTimeout(t);
    }
  }, [active]);

  useEffect(() => {
    burst.current = 1;
  }, [pulse]);

  useEffect(() => {
    if (!mounted) return;
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const resize = () => {
      w = innerWidth;
      h = innerHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const count = Math.round(Math.min(160, (w * h) / 9000));
    const motes: Mote[] = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.8 + 0.4,
      vx: (Math.random() - 0.5) * 0.15,
      vy: Math.random() * 0.25 + 0.05,
      hue: Math.random() < 0.7 ? 178 : 312,
      glow: 0,
      tw: Math.random() * Math.PI * 2,
    }));
    const bubbles: Bubble[] = [];
    const onMove = (e: PointerEvent) => (pointer.current = { x: e.clientX, y: e.clientY });
    addEventListener("pointermove", onMove);
    addEventListener("resize", resize);

    let raf = 0;
    let t = 0;
    const frame = () => {
      t += 1;
      ctx.clearRect(0, 0, w, h);
      const { x: px, y: py } = pointer.current;
      const b = burst.current;
      if (b > 0.01 && !reduce) {
        // 石を置くたびに泡を少し出す
        if (b === 1) for (let i = 0; i < 6; i++) bubbles.push({ x: Math.random() * w, y: h + 10, r: Math.random() * 5 + 2, vy: Math.random() * 1.2 + 0.8, wob: Math.random() * 6 });
        burst.current *= 0.94;
      }
      if (!reduce && t % 50 === 0 && bubbles.length < 30)
        bubbles.push({ x: Math.random() * w, y: h + 10, r: Math.random() * 4 + 1.5, vy: Math.random() * 0.7 + 0.4, wob: Math.random() * 6 });

      for (const m of motes) {
        const dx = m.x - px;
        const dy = m.y - py;
        const d2 = dx * dx + dy * dy;
        // 指やカーソルの近くは光って、少し逃げる
        if (d2 < 140 * 140) {
          const d = Math.sqrt(d2) || 1;
          m.glow = Math.min(1, m.glow + 0.12);
          if (!reduce) {
            m.x += (dx / d) * 0.9;
            m.y += (dy / d) * 0.9;
          }
        } else m.glow *= 0.96;
        if (!reduce) {
          m.x += m.vx + Math.sin((t + m.tw * 60) / 120) * 0.08;
          m.y += m.vy;
        }
        if (m.y > h + 4) {
          m.y = -4;
          m.x = Math.random() * w;
        }
        if (m.x < -4) m.x = w + 4;
        if (m.x > w + 4) m.x = -4;
        const twinkle = 0.35 + 0.25 * Math.sin(t / 40 + m.tw) + m.glow * 0.6 + b * 0.3;
        const rr = m.r * (1 + m.glow * 1.6);
        ctx.beginPath();
        ctx.fillStyle = `hsla(${m.hue}, 95%, ${62 + m.glow * 20}%, ${Math.min(1, twinkle)})`;
        ctx.shadowColor = `hsla(${m.hue}, 100%, 60%, 0.9)`;
        ctx.shadowBlur = 6 + m.glow * 14;
        ctx.arc(m.x, m.y, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const bb = bubbles[i];
        bb.y -= bb.vy;
        const x = bb.x + Math.sin((bb.y + bb.wob * 40) / 30) * 4;
        ctx.beginPath();
        ctx.strokeStyle = "rgba(160, 245, 255, 0.45)";
        ctx.lineWidth = 1;
        ctx.arc(x, bb.y, bb.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.fillStyle = "rgba(220, 255, 255, 0.5)";
        ctx.arc(x - bb.r * 0.35, bb.y - bb.r * 0.35, bb.r * 0.25, 0, Math.PI * 2);
        ctx.fill();
        if (bb.y < -20) bubbles.splice(i, 1);
      }
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", onMove);
      removeEventListener("resize", resize);
    };
  }, [mounted]);

  if (!mounted) return null;
  return (
    <div className={`abyss${active ? " is-on" : ""}`} aria-hidden>
      <div className="abyss-water" />
      <div className="abyss-rays" />
      <canvas ref={canvas} className="abyss-canvas" />
      <Kajika pulse={pulse} />
    </div>
  );
}
