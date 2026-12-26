"use client";
import { useEffect, useRef, useState } from "react";
import FlapBoard from "./FlapBoard";

function LockIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      aria-hidden="true"
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export default function QuestScreen({
  data,
  viewNo,
  pickStop,
  onAnswer,
  onLogout,
  onReset,
  onPreview,
  soundOn,
  toggleSound,
  dimmed,
}) {
  const ch = data.chapters[viewNo - 1];
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [shake, setShake] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const inputRef = useRef(null);
  const shakeT = useRef(null);
  const busy = useRef(false);

  useEffect(() => {
    setText("");
  }, [viewNo, ch?.question?.id]);
  useEffect(() => () => clearTimeout(shakeT.current), []);

  const submit = async (e) => {
    e.preventDefault();
    if (pending || busy.current || !text.trim() || !ch?.question) return;
    busy.current = true;
    setPending(true);
    const v = await onAnswer(text.trim(), ch.question.id);
    busy.current = false;
    setPending(false);
    if (v && !v.correct) {
      setShake(true);
      shakeT.current = setTimeout(() => setShake(false), 500);
    }
    if (v?.correct) setText("");
    inputRef.current?.focus();
  };

  const doneCount = data.chapters.filter((c) => c.status === "done").length;
  const totalSolved = data.chapters.reduce((s, c) => s + c.solvedCount, 0);
  const isAdmin = data.user.role === "admin";

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-plane">✈</span>
          <span className="brand-name">
            наш маршрут<small>birthday express</small>
          </span>
        </div>
        <nav className="stops" aria-label="Главы">
          {data.chapters.map((c) => (
            <button
              key={c.no}
              className={`stop ${c.status} ${viewNo === c.no ? "current" : ""}`}
              style={{ "--acc": c.accent }}
              onClick={() => pickStop(c.no)}
            >
              <span className="stop-dot">
                {c.status === "done" ? (
                  "✓"
                ) : c.status === "locked" ? (
                  <LockIcon />
                ) : (
                  c.no
                )}
              </span>
              <span className="stop-label">
                {c.status === "done" ? c.country : `Глава ${c.no}`}
              </span>
            </button>
          ))}
        </nav>
        <div className="top-controls">
          <span className="chip progress-chip">✦ {totalSolved}/50</span>
          <button
            className="icon-btn"
            onClick={toggleSound}
            aria-pressed={soundOn}
            title={soundOn ? "Выключить звук" : "Включить звук"}
          >
            {soundOn ? "🔊" : "🔇"}
          </button>
          {isAdmin && (
            <button
              className="icon-btn"
              onClick={onPreview}
              title="Посмотреть экран таймера"
            >
              ⏳
            </button>
          )}
          {isAdmin && (
            <button
              className="icon-btn danger"
              onClick={() => setConfirm(true)}
              title="Сбросить мой прогресс"
            >
              ↺
            </button>
          )}
          <span className={`chip user-chip ${isAdmin ? "admin" : "girl"}`}>
            {isAdmin ? "🛠 админ" : "♥ " + data.user.login}
          </span>
          <button className="icon-btn" onClick={onLogout} title="Выйти">
            ⎋
          </button>
        </div>
      </header>

      <main className="quest">
        <section className="quest-main">
          <div className="chapter-head" style={{ "--acc": ch.accent }}>
            <div className="kicker chapter-kicker">
              ГЛАВА {ch.no} ·{" "}
              {ch.status === "done" ? "ОТКРЫТО" : "ПУНКТ НАЗНАЧЕНИЯ ЗАСЕКРЕЧЕН"}
            </div>
            <h1 className="chapter-title">
              {ch.status === "done"
                ? `${ch.flag} ${ch.country}`
                : "Собери слово на табло"}
            </h1>
            <div className="dots">
              {[...Array(10)].map((_, i) => (
                <span
                  key={i}
                  className={`dot ${i < ch.solvedCount ? "on" : ""}`}
                />
              ))}
            </div>
          </div>

          <FlapBoard
            key={ch.no}
            board={ch.board}
            completed={ch.status === "done"}
            word={ch.word}
            accent={ch.accent}
            dimmed={dimmed}
          />

          {ch.status === "active" && ch.question && (
            <form className={`ask ${shake ? "shake" : ""}`} onSubmit={submit}>
              <div className="ask-chip">ВОПРОС {ch.question.index}/10</div>
              <p className="ask-prompt">{ch.question.prompt}</p>
              {isAdmin && ch.question.hint && (
                <p className="ask-hint">🛠 ждут: {ch.question.hint}</p>
              )}
              <div className="ask-row">
                <input
                  ref={inputRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Твой ответ…"
                  autoComplete="off"
                  maxLength={120}
                  disabled={pending}
                />
                <button
                  className="btn primary"
                  disabled={pending || !text.trim()}
                >
                  {pending ? "Проверяем…" : "Ответить ✦"}
                </button>
              </div>
            </form>
          )}

          {ch.status === "done" && (
            <div className="done-note">
              <span>Глава пройдена ✓</span>
              {ch.no < 5 && (
                <button
                  className="btn ghost"
                  onClick={() => pickStop(ch.no + 1)}
                >
                  Следующая глава →
                </button>
              )}
              {ch.no === 5 && <span>Весь маршрут собран ✦</span>}
            </div>
          )}
        </section>

        <aside className="side">
          <div className="panel">
            <h3>Наш маршрут</h3>
            <ol className="route-list">
              {data.chapters.map((c) => (
                <li
                  key={c.no}
                  className={c.status}
                  style={{ "--acc": c.accent }}
                >
                  <span className="rl-dot">
                    {c.status === "done"
                      ? "✓"
                      : c.status === "locked"
                        ? "🔒"
                        : c.no}
                  </span>
                  <span className="rl-name">
                    {c.status === "done"
                      ? `${c.flag} ${c.country}`
                      : c.status === "active"
                        ? "собираем слово…"
                        : "засекречено"}
                  </span>
                  <span className="rl-count">{c.solvedCount}/10</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="panel">
            <h3>Как играть</h3>
            <ul className="rules">
              <li>Отвечай на вопросы о нас ♥</li>
              <li>Верный ответ — буква на табло</li>
              <li>10 ответов — буквы соберутся в слово</li>
              <li>Слово откроет следующую главу</li>
              <li>Ошибаться можно сколько угодно</li>
            </ul>
          </div>
          <div className="panel stats-panel">
            <div>
              <b>{doneCount}/5</b>
              <span>глав пройдено</span>
            </div>
            <div>
              <b>{totalSolved}/50</b>
              <span>букв собрано</span>
            </div>
          </div>
        </aside>

        {confirm && (
          <div className="modal-scrim" onClick={() => setConfirm(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h3>Сбросить мой прогресс?</h3>
              <p>
                Все главы, кроме первой, снова закроются, буквы и решённые
                вопросы обнулятся. Только для админа — прогресс Любимика не
                пострадает.
              </p>
              <div className="modal-row">
                <button className="btn ghost" onClick={() => setConfirm(false)}>
                  Отмена
                </button>
                <button
                  className="btn danger"
                  onClick={() => {
                    setConfirm(false);
                    onReset();
                  }}
                >
                  Сбросить ↺
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
