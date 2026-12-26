'use client';
import { useLayoutEffect, useRef, useState } from 'react';

export default function FinaleOverlay({ finale, onNext }) {
  const stage = useRef(null);
  const [phase, setPhase] = useState('gather');
  const [geo, setGeo] = useState(null);
  const timers = useRef([]);

  useLayoutEffect(() => {
    const calc = () => {
      const el = stage.current;
      if (!el) return;
      const w = el.clientWidth, h = el.clientHeight;
      const tile = Math.min(w / 5.8, 78);
      const cw = w / 5, chh = h / 3;
      const len = finale.word.length;
      const ws = Math.min((w - 16) / len - 6, 72);
      const rowW = len * ws + (len - 1) * 6;
      const sx = (w - rowW) / 2, sy = h / 2 - ws / 2;
      const ghosts = [...Array(15)].map((_, i) => {
        const col = i % 5, row = Math.floor(i / 5);
        return { x: col * cw + (cw - tile) / 2, y: row * chh + (chh - tile) / 2, s: tile };
      });
      const tiles = finale.layout.map((s, i) => {
        const col = s.cell % 5, row = Math.floor(s.cell / 5);
        return {
          ...s, i,
          x0: col * cw + (cw - tile) / 2, y0: row * chh + (chh - tile) / 2, s0: tile,
          x1: s.real ? sx + s.wordIndex * (ws + 6) : 0, y1: sy, s1: ws,
        };
      });
      setGeo({ ghosts, tiles });
    };
    calc();
    window.addEventListener('resize', calc);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) setPhase('ready');
    else {
      timers.current.push(setTimeout(() => setPhase('fly'), 650));
      timers.current.push(setTimeout(() => setPhase('zoom'), 2200));
      timers.current.push(setTimeout(() => setPhase('ready'), 3000));
    }
    return () => {
      window.removeEventListener('resize', calc);
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [finale]);

  const flying = phase !== 'gather';

  return (
    <div className="finale" role="dialog" aria-modal="true">
      <div className={`finale-zoom ${phase === 'zoom' || phase === 'ready' ? 'zooming' : ''}`}>
        <div className={`finale-stage ${flying ? 'stage-fly' : ''}`} ref={stage}>
          {geo && geo.ghosts.map((g, i) => (
            <div key={`g${i}`} className="finale-ghost" style={{ left: g.x, top: g.y, width: g.s, height: g.s }} />
          ))}
          {geo && geo.tiles.map(t => {
            const go = flying && t.real;
            const hide = flying && !t.real;
            const size = go ? t.s1 : t.s0;
            return (
              <div key={t.i} className={`finale-tile ${t.real ? 'real' : ''} ${hide ? 'gone' : ''}`}
                style={{
                  left: go ? t.x1 : t.x0, top: go ? t.y1 : t.y0,
                  width: size, height: size, fontSize: size * 0.5,
                  transitionDelay: `${t.i * 55}ms`, '--acc': finale.accent,
                }}>
                {t.letter}
              </div>
            );
          })}
        </div>
      </div>
      <div className={`finale-msg ${phase === 'ready' ? 'show' : ''}`}>
        <div className="finale-flag">{finale.flag} {finale.country}</div>
        <p className="finale-text">{finale.message}</p>
        <button className="btn primary" onClick={onNext}>
          {finale.allDone ? 'Собрать весь маршрут ✦' : `Открыть главу ${finale.no + 1} →`}
        </button>
      </div>
    </div>
  );
}