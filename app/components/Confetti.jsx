'use client';
import { useEffect, useRef } from 'react';

const COLORS = ['#e8899e', '#f6c9d4', '#b79bd6', '#ef8354', '#e9b44c', '#7c93d6', '#58a89a'];

export default function Confetti({ burst }) {
  const ref = useRef(null);
  const parts = useRef([]);
  const raf = useRef(0);
  const running = useRef(false);
  const startRef = useRef(() => {});

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const resize = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * d;
      canvas.height = window.innerHeight * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = () => {
      const w = window.innerWidth, h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      parts.current = parts.current.filter(p => p.life > 0 && p.y < h + 40);
      for (const p of parts.current) {
        p.vy += 0.12; p.vx *= 0.99;
        p.x += p.vx; p.y += p.vy;
        p.rot += p.vr; p.life -= 0.008;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.fillStyle = p.color;
        if (p.shape === 'heart') {
          ctx.font = `${p.s}px serif`; ctx.textAlign = 'center';
          ctx.fillText('♥', 0, p.s / 3);
        } else if (p.shape === 'petal') {
          ctx.beginPath(); ctx.ellipse(0, 0, p.s * 0.7, p.s * 0.4, 0, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        }
        ctx.restore();
      }
      if (parts.current.length) raf.current = requestAnimationFrame(loop);
      else { running.current = false; ctx.clearRect(0, 0, w, h); }
    };
    startRef.current = () => {
      if (!running.current) { running.current = true; raf.current = requestAnimationFrame(loop); }
    };
    return () => { cancelAnimationFrame(raf.current); window.removeEventListener('resize', resize); };
  }, []);

  useEffect(() => {
    if (!burst) return;
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = 0; i < 130; i++) {
      const left = i % 2 === 0;
      parts.current.push({
        x: left ? w * 0.12 : w * 0.88, y: h * 0.92,
        vx: (left ? 1 : -1) * (2 + Math.random() * 5) + (Math.random() * 2 - 1),
        vy: -(7 + Math.random() * 7),
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.25,
        s: 8 + Math.random() * 10, life: 1.4 + Math.random() * 0.6,
        color: COLORS[i % COLORS.length],
        shape: i % 5 === 0 ? 'heart' : i % 3 === 0 ? 'petal' : 'rect',
      });
    }
    startRef.current();
  }, [burst]);

  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}