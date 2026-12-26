"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Background from "./components/Background";
import Confetti from "./components/Confetti";
import LoginScreen from "./components/LoginScreen";
import GateScreen from "./components/GateScreen";
import QuestScreen from "./components/QuestScreen";
import FinaleOverlay from "./components/FinaleOverlay";
import GrandRoute from "./components/GrandRoute";
import { sound } from "@/lib/sounds";

async function api(path, { method = "GET", body, timeout = 15000 } = {}) {
  const r = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

const newAttemptId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export default function Page() {
  const [boot, setBoot] = useState(true);
  const [data, setData] = useState(null);
  const [viewNo, setViewNo] = useState(1);
  const [finale, setFinale] = useState(null);
  const [grand, setGrand] = useState(false);
  const [preview, setPreview] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [burst, setBurst] = useState(0);
  const [netErr, setNetErr] = useState("");
  const offset = useRef(0);
  const tid = useRef(0);
  const timers = useRef([]);
  const lastSync = useRef(0);
  const inFlight = useRef(false);
  const answerBusy = useRef(false);

  const toast = useCallback((text, tone = "info") => {
    const id = ++tid.current;
    const tilt = (Math.random() * 6 - 3).toFixed(1);
    setToasts((t) => [...t.slice(-2), { id, text, tone, tilt }]);
    timers.current.push(
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600),
    );
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const apply = useCallback((s, { fresh = false } = {}) => {
    if (s.serverNow) offset.current = Date.parse(s.serverNow) - Date.now();
    setData(s);
    setNetErr("");
    if (s.chapters) {
      const cur = s.chapters.find((c) => c.status === "active");
      if (fresh) {
        setViewNo(cur ? cur.no : 5);
        setGrand(!!s.allDone);
      } else
        setViewNo((v) => {
          const ch = s.chapters[v - 1];
          return ch && ch.status !== "locked" ? v : cur ? cur.no : 5;
        });
    }
    try {
      localStorage.setItem("bday:cache", JSON.stringify(s));
    } catch {}
  }, []);

  const load = useCallback(
    async (opts = {}) => {
      if (inFlight.current) return;
      inFlight.current = true;
      lastSync.current = Date.now();
      try {
        const { ok, status, j } = await api("/api/state", { timeout: 12000 });
        if (status === 401) {
          setData(null);
          try {
            localStorage.removeItem("bday:cache");
          } catch {}
        } else if (!ok) {
          setNetErr(j.error || "Ошибка " + status);
        } else {
          apply(j, opts);
        }
      } catch {
        setNetErr("Сервер не ответил за 12 сек — нажми «Повторить»");
      }
      inFlight.current = false;
      setBoot(false);
    },
    [apply],
  );

  useEffect(() => {
    try {
      const c = localStorage.getItem("bday:cache");
      if (c) setData(JSON.parse(c));
    } catch {}
    setSoundOn(sound.on);
    load({ fresh: true });
    const onFocus = () => {
      if (Date.now() - lastSync.current > 15000) load();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const onLogin = useCallback(
    async (login, password) => {
      try {
        const { ok, j } = await api("/api/login", {
          method: "POST",
          body: { login, password },
          timeout: 20000,
        });
        if (!ok)
          return { ok: false, error: j.error || "Неверный логин или пароль" };
        sound.unlock();
        apply(j, { fresh: true });
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: "Сервер не ответил за 20 сек — попробуй ещё раз",
        };
      }
    },
    [apply],
  );

  const onLogout = useCallback(() => {
    setData(null);
    setGrand(false);
    setFinale(null);
    setPreview(false);
    setViewNo(1);
    try {
      localStorage.removeItem("bday:cache");
    } catch {}
    void api("/api/logout", { method: "POST", timeout: 8000 }).catch(() => {});
  }, []);

  const onAnswer = useCallback(
    async (text, questionId) => {
      if (answerBusy.current) return null;
      answerBusy.current = true;
      const attemptId = newAttemptId();
      try {
        const { ok, status, j } = await api("/api/answer", {
          method: "POST",
          body: { answer: text, questionId, attemptId },
          timeout: 15000,
        });
        if (status === 409) {
          if (j.state) apply(j.state);
          toast(j.error || "Вопрос сменился — экран обновлён", "warn");
          return null;
        }
        if (!ok) {
          toast(j.error || "Что-то пошло не так", "bad");
          return null;
        }
        apply(j.state);
        const v = j.verdict;
        if (v.correct) {
          sound.good();
          toast(v.toast, "good");
        } else {
          sound.bad();
          toast(v.toast, "bad");
        }
        if (v.finale) {
          setFinale(v.finale);
          setBurst((b) => b + 1);
          sound.win();
        }
        return v;
      } catch {
        toast("Сервер не ответил за 15 сек — сверяю прогресс…", "warn");
        await load();
        return null;
      } finally {
        answerBusy.current = false;
      }
    },
    [apply, toast, load],
  );

  const onReset = useCallback(async () => {
    try {
      const { ok, j } = await api("/api/reset", {
        method: "POST",
        timeout: 15000,
      });
      if (!ok) {
        toast(j.error || "Не удалось сбросить", "bad");
        return;
      }
      setFinale(null);
      setGrand(false);
      setPreview(false);
      apply(j, { fresh: true });
      toast("Прогресс сброшен — начинаем заново ✦", "info");
    } catch {
      toast("Сервер не ответил за 15 сек — попробуй ещё раз", "bad");
    }
  }, [apply, toast]);

  const onFinaleNext = useCallback(() => {
    const f = finale;
    setFinale(null);
    if (!f) return;
    if (f.allDone) {
      setGrand(true);
      setBurst((b) => b + 1);
      sound.win();
    } else {
      setViewNo(f.no + 1);
      sound.unlock();
    }
  }, [finale]);

  const toggleSound = () => setSoundOn(sound.toggle());
  const pickStop = (no) => {
    const ch = data?.chapters?.[no - 1];
    if (!ch) return;
    if (ch.status === "locked") {
      toast("Сначала собери слово в предыдущей главе 🔒", "warn");
      return;
    }
    setViewNo(no);
  };

  const user = data?.user;
  const gate = data?.gate;
  const inQuest = !!(
    user &&
    gate?.open &&
    !preview &&
    !grand &&
    data?.chapters
  );

  let screen;
  if (boot && !data) {
    screen = (
      <div className="boot">
        <div className="boot-star">✈</div>
        <p>Проверяем билет…</p>
      </div>
    );
  } else if (!user) {
    screen = <LoginScreen onLogin={onLogin} />;
  } else if (gate && !gate.open) {
    screen = (
      <GateScreen
        gate={gate}
        offset={offset.current}
        onExpire={() => load({ fresh: true })}
        onLogout={onLogout}
      />
    );
  } else if (preview && user.role === "admin") {
    screen = (
      <GateScreen
        gate={gate}
        offset={offset.current}
        preview
        onExit={() => setPreview(false)}
        onLogout={onLogout}
      />
    );
  } else if (grand && data.allDone) {
    screen = (
      <GrandRoute
        chapters={data.chapters}
        onBack={() => setGrand(false)}
        onBurst={() => setBurst((b) => b + 1)}
      />
    );
  } else if (data?.chapters) {
    screen = (
      <QuestScreen
        data={data}
        viewNo={viewNo}
        pickStop={pickStop}
        onAnswer={onAnswer}
        onLogout={onLogout}
        onReset={onReset}
        onPreview={() => setPreview(true)}
        soundOn={soundOn}
        toggleSound={toggleSound}
        dimmed={!!finale}
      />
    );
  } else {
    screen = (
      <div className="boot">
        <div className="boot-star">✈</div>
        <p>Загрузка…</p>
      </div>
    );
  }

  return (
    <>
      <Background />
      {screen}
      {!inQuest && (
        <button
          className="icon-btn sound-fab"
          onClick={toggleSound}
          aria-pressed={soundOn}
          title={soundOn ? "Выключить звук" : "Включить звук"}
        >
          {soundOn ? "🔊" : "🔇"}
        </button>
      )}
      {finale && <FinaleOverlay finale={finale} onNext={onFinaleNext} />}
      <Confetti burst={burst} />
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.tone}`}
            style={{ "--tilt": t.tilt + "deg" }}
          >
            {t.text}
          </div>
        ))}
      </div>
      {netErr && (
        <div className="neterr">
          {netErr}
          <button onClick={() => load()}>Повторить</button>
        </div>
      )}
    </>
  );
}
