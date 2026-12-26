'use client';
import { useState } from 'react';

export default function LoginScreen({ onLogin }) {
  const [login, setLogin] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [pending, setPending] = useState(false);
  const [shake, setShake] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (pending) return;
    setPending(true); setErr('');
    const r = await onLogin(login, pass);
    setPending(false);
    if (!r.ok) {
      setErr(r.error);
      setShake(true);
      setTimeout(() => setShake(false), 500);
    }
  };

  return (
    <div className="login-wrap">
      <div className={`login-card ${shake ? 'shake' : ''}`}>
        <div className="ticket-head">
          <div className="kicker">BIRTHDAY EXPRESS · ПОСАДКА</div>
          <h1 className="login-title">Вход в путешествие</h1>
          <p className="login-sub">Подарок, который собирается по буквам</p>
          <svg className="art-route" viewBox="0 0 300 60" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="rg" x1="0" y1="0" x2="300" y2="0" gradientUnits="userSpaceOnUse">
                <stop stopColor="#e9b44c" /><stop offset="0.3" stopColor="#ef8354" />
                <stop offset="0.55" stopColor="#d45d79" /><stop offset="0.8" stopColor="#7c93d6" />
                <stop offset="1" stopColor="#58a89a" />
              </linearGradient>
            </defs>
            <path d="M12 42 C 60 12, 120 54, 170 30 S 250 18, 288 34" stroke="url(#rg)" strokeWidth="2" />
            <circle cx="12" cy="42" r="5" fill="#e9b44c" />
            <circle cx="80" cy="27" r="5" fill="#ef8354" />
            <circle cx="140" cy="42" r="5" fill="#d45d79" />
            <circle cx="205" cy="24" r="5" fill="#7c93d6" />
            <circle cx="288" cy="34" r="5" fill="#58a89a" />
          </svg>
          <p className="login-sub">5 глав · 5 слов · 1 путешествие</p>
        </div>
        <div className="perf" />
        <form className="login-form" onSubmit={submit}>
          <label>Логин
            <input value={login} onChange={e => setLogin(e.target.value)} placeholder="Как мы друг друга называем…" autoComplete="username" />
          </label>
          <p className="hint">💡 то, как мы друг друга называем, с большой буквы</p>
          <label>Пароль
            <input type="password" value={pass} onChange={e => setPass(e.target.value)} placeholder="••••" autoComplete="current-password" />
          </label>
          <p className="hint">💡 наша годовщина в формате ДДММ</p>
          {err && <div className="login-err">{err}</div>}
          <button className="btn primary wide" disabled={pending || !login.trim() || !pass}>
            {pending ? 'Проверяем билет…' : 'Открыть подарок ✦'}
          </button>
        </form>
      </div>
    </div>
  );
}