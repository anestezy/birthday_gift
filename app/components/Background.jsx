'use client';
import { useEffect, useRef } from 'react';

const PETAL_COLORS = ['#f6c9d4', '#e3d9f5', '#fde3d2', '#f9d7de', '#d9ece7'];

export default function Background() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w, h, petals = [], raf = 0, running = true;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = w < 720 ? 14 : 26;
      petals = Array.from({ length: n }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        s: 5 + Math.random() * 9,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.01,
        vy: 0.12 + Math.random() * 0.3,
        sway: Math.random() * Math.PI * 2,
        color: PETAL_COLORS[Math.floor(Math.random() * PETAL_COLORS.length)],
        alpha: 0.3 + Math.random() * 0.3,
        heart: Math.random() < 0.18,
      }));
      if (reduced) draw(0);
    };

    const draw = (now) => {
      ctx.clearRect(0, 0, w, h);
      for (const p of petals) {
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.heart) {
          ctx.font = `${p.s * 1.6}px serif`;
          ctx.textAlign = 'center';
          ctx.fillText('♥', 0, p.s / 2);
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        if (!reduced) {
          p.y += p.vy;
          p.sway += 0.008;
          p.x += Math.sin(p.sway) * 0.3;
          p.rot += p.vr;
          if (p.y > h + 20) { p.y = -20; p.x = Math.random() * w; }
        }
      }
      if (running && !reduced) raf = requestAnimationFrame(draw);
    };

    const onVis = () => {
      if (reduced) return;
      if (document.hidden) { running = false; cancelAnimationFrame(raf); }
      else if (!running) { running = true; raf = requestAnimationFrame(draw); }
    };

    resize();
    if (!reduced) raf = requestAnimationFrame(draw);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <div className="bg" aria-hidden="true">
      <div className="blob b1" /><div className="blob b2" /><div className="blob b3" /><div className="blob b4" />
      <canvas ref={ref} className="petals" />
      <div className="grain" />
    </div>
  );
}