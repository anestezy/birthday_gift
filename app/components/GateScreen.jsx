'use client';
import { useEffect, useRef, useState } from 'react';

export default function GateScreen({ gate, offset = 0, preview = false, onExit, onExpire, onLogout }) {
  const target = Date.parse(gate.openAt);
  const calc = () => Math.max(0, target - (Date.now() + offset));
  const [ms, setMs] = useState(calc);
  const fired = useRef(false);

  useEffect(() => {
    const iv = setInterval(() => {
      const left = Math.max(0, target - (Date.now() + offset));
      setMs(left);
      if (left <= 0 && !fired.current) {
        fired.current = true;
        clearInterval(iv);
        if (!preview && onExpire) onExpire();
      }
    }, 1000);
    return () => clearInterval(iv);
  }, [target, offset, preview]); // eslint-disable-line

  const d = Math.floor(ms / 86400000);
  const h = Math.floor(ms / 3600000) % 24;
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const parts = [[d, 'дней'], [h, 'часов'], [m, 'минут'], [s, 'секунд']];
  const when = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(gate.openAt));

  return (
    <div className="gate">
      {preview && (
        <div className="preview-badge">🛠 превью таймера · админ
          <button className="btn ghost sm" onClick={onExit}>← к квесту</button>
        </div>
      )}
      <div className="kicker">СКОРО ОТПРАВЛЕНИЕ ✈ {when}</div>
      <h1 className="gate-title">Уже ждешь?)</h1>
      <p className="gate-sub">Кое-что большое собирается по буквам. Откроется ровно в полночь — и ни секундой раньше <span className="gate-heart">♥</span></p>
      <div className="count-grid">
        {parts.map(([v, label]) => (
          <div className="count-card" key={label}>
            <div className="count-num">
              {String(v).padStart(2, '0').split('').map((ch, i) => (
                <span className="digit" key={`${i}-${ch}`}>{ch}</span>
              ))}
            </div>
            <div className="count-label">{label}</div>
          </div>
        ))}
      </div>
      <div className="ticket">
        <div className="ticket-left"><b>BIRTHDAY EXPRESS</b><span>пассажир: Любимик · место: сердце</span></div>
        <div className="ticket-bar" aria-hidden="true" />
        <div className="ticket-right"><b>29.12</b><span>выход ♥</span></div>
      </div>
      <button className="link-btn" onClick={onLogout}>выйти</button>
    </div>
  );
}