'use client';
import { useEffect } from 'react';

export default function GrandRoute({ chapters, onBack, onBurst }) {
  useEffect(() => {
    onBurst();
    const iv = setInterval(onBurst, 2600);
    const stop = setTimeout(() => clearInterval(iv), 11000);
    return () => { clearInterval(iv); clearTimeout(stop); };
  }, []); // eslint-disable-line

  return (
    <div className="grand">
      <div className="kicker">МАРШРУТ СОБРАН · 5/5 ✦</div>
      <h1 className="grand-title">С днём рождения, любимик! <span className="heart">♥</span></h1>
      <p className="grand-sub">Пять слов — пять стран. Это наше путешествие: собирай чемодан, поезд отправляется.</p>
      <div className="grand-route">
        {chapters.map((c, i) => (
          <div key={c.no} className="grand-card" style={{ '--acc': c.accent, '--d': `${i * 140}ms` }}>
            <span className="grand-flag">{c.flag}</span>
            <b>{c.country}</b>
            <span className="grand-no">глава {c.no} ✓</span>
          </div>
        ))}
      </div>
      <button className="btn ghost" onClick={onBack}>← Вернуться к главам</button>
    </div>
  );
}