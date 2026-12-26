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
      lastSync.current = Date.now();
      try {
        const r = await fetch("/api/state", { cache: "no-store" });
        if (r.status === 401) {
          setData(null);
          try {
            localStorage.removeItem("bday:cache");
          } catch {}
          setBoot(false);
          return;
        }
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Ошибка ${r.status}`);
        apply(j, opts);
      } catch (e) {
        setNetErr(e.message || "Связь потерялась");
      }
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
      if (Date.now() - lastSync.current > 4000) load();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const onLogin = useCallback(
    async (login, password) => {
      try {
        const r = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ login, password }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok)
          return { ok: false, error: j.error || "Неверный логин или пароль" };
        sound.unlock();
        apply(j, { fresh: true });
        return { ok: true };
      } catch {
        return { ok: false, error: "Нет связи с сервером" };
      }
    },
    [apply],
  );

  const onLogout = useCallback(async () => {
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {}
    setData(null);
    setGrand(false);
    setFinale(null);
    setPreview(false);
    setViewNo(1);
    try {
      localStorage.removeItem("bday:cache");
    } catch {}
  }, []);

  const onAnswer = useCallback(
    async (text) => {
      try {
        const r = await fetch("/api/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answer: text }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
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
        toast("Связь потерялась — попробуй ещё раз", "bad");
        return null;
      }
    },
    [apply, toast],
  );

  const onReset = useCallback(async () => {
    try {
      const r = await fetch("/api/reset", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(j.error || "Не удалось сбросить", "bad");
        return;
      }
      setFinale(null);
      setGrand(false);
      setPreview(false);
      apply(j, { fresh: true });
      toast("Прогресс сброшен — начинаем заново ✦", "info");
    } catch {
      toast("Связь потерялась", "bad");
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
