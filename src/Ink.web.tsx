import { useEffect, useRef, useState } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { wrapGoal } from './lines';
import { size, space } from './theme';

export function useInkFont(_goal: string, loaded: boolean) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    // Expo registers the face lazily on web. Wait for the actual file before measuring.
    document.fonts.ready
      .then(() => document.fonts.load('40px Caveat'))
      .then((faces) => {
        if (alive && faces.length) setReady(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [loaded]);
  return ready;
}

export function Ink({
  goal,
  width,
  height,
  scale,
  duration,
  clock,
  color,
}: {
  goal: string;
  width: number;
  height: number;
  scale: number;
  duration: number;
  clock: SharedValue<number>;
  color: string;
  font: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !width || !height) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = color;
    let em = size.display * scale;
    const measure = (s: string) => ctx.measureText(s).width;
    let rows: string[];
    while (true) {
      ctx.font = em + 'px Caveat';
      rows = wrapGoal(goal, width - 2 * space.xxl, measure);
      if (rows.length * em * 1.28 < height - 64 || em <= 14) break;
      em -= 2;
    }
    const total = rows.reduce((sum, s) => sum + measure(s), 0) || 1;
    let start = 0;
    const lines = rows.map((s, i) => {
      const w = measure(s);
      const line = {
        s,
        x: (width - w) / 2,
        y: height / 2 + (i - (rows.length - 1) / 2) * em * 1.28 + em * 0.24,
        w,
        start,
        ms: (duration * w) / total,
      };
      start += line.ms;
      ctx.fillText(s, line.x, line.y);
      return line;
    });
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const dust: { x: number; y: number; dx: number; dy: number; r: number; delay: number }[] = [];
    for (let y = 0; y < height; y += 1.6)
      for (let x = 0; x < width; x += 1.6) {
        if (pixels[4 * (Math.floor(y * ratio) * canvas.width + Math.floor(x * ratio)) + 3] > 70)
          dust.push({
            x,
            y,
            dx: Math.random() * 62 - 31,
            dy: 45 + Math.random() * 95,
            r: 1 + Math.random(),
            delay: Math.random() * 0.15,
          });
      }
    const pen = new Path2D('M0 0 L-3 -8 L3 -8 Z M-3 -10 L-3 -34 Q0 -39 3 -34 L3 -10 Z');
    let frame = 0;
    function render() {
      if (!ctx) return;
      const t = clock.value;
      const elapsed = t - duration - 700;
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = Math.max(0, Math.min(1, 1 - elapsed / 230));
      for (const l of lines) {
        if (t <= l.start || elapsed >= 230) continue;
        if (t >= l.start + l.ms) {
          ctx.fillText(l.s, l.x, l.y);
          continue;
        }
        const edge = l.x + (l.w * (t - l.start)) / l.ms;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, edge, height);
        ctx.clip();
        ctx.fillText(l.s, l.x, l.y);
        ctx.restore();
        ctx.save();
        ctx.translate(edge, l.y - em * (0.16 + 0.09 * Math.sin(t * 0.047)));
        ctx.rotate(0.64 + 0.035 * Math.sin(t * 0.023));
        ctx.fill(pen);
        ctx.restore();
      }
      if (elapsed > 0) {
        ctx.globalAlpha = Math.max(0, Math.min(1, elapsed / 160, (1200 - elapsed) / 850));
        for (const p of dust) {
          const u = Math.max(0, (elapsed / 1200 - p.delay) / (1 - p.delay));
          ctx.fillRect(p.x + u * p.dx, p.y - u * u * p.dy - 22 * u, p.r, p.r);
        }
      }
      if (elapsed < 1200) frame = requestAnimationFrame(render);
    }
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [goal, width, height, scale, duration, clock, color]);
  return <canvas ref={ref} aria-label={goal} style={{ width, height }} />;
}
