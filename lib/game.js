import { db, friendly, ensureSeed } from "./db";
import { CHAPTERS, QUESTIONS, OPEN_AT_ISO } from "./data";
import { isCorrect } from "./validate";
import { tgLog, esc, bg } from "./telegram";

const GOOD = ["молодиц", "так держать, поппи"];
const BAD = [
  "чут-чут не угадала",
  "попробуй еще раз, любимик",
  "все получится, милик",
];
const ALPHABET = "АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЫЭЮЯ";
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const QMAP = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const GENERAL_ALL = QUESTIONS.filter((q) => !q.chapter).map((q) => q.id);

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function gateOpenFor(role) {
  return role === "admin" || Date.now() >= Date.parse(OPEN_AT_ISO);
}

function baseState(user) {
  return {
    user: { login: user.display, role: user.role },
    gate: { open: gateOpenFor(user.role), openAt: OPEN_AT_ISO },
    serverNow: new Date().toISOString(),
  };
}

function stateFromRows(user, rows) {
  const current = rows.find((r) => !r.completed);
  const chapters = rows.map((r) => {
    const meta = CHAPTERS[r.chapter_no - 1];
    const status = r.completed
      ? "done"
      : current && r.chapter_no === current.chapter_no
        ? "active"
        : "locked";
    const ch = {
      no: r.chapter_no,
      accent: meta.accent,
      status,
      solvedCount: r.solved_count,
      total: 10,
      board: r.layout
        .slice(0, r.solved_count)
        .map((s) => ({ cell: s.cell, letter: s.letter })),
    };
    if (r.completed) {
      ch.country = meta.country;
      ch.word = meta.word;
      ch.flag = meta.flag;
      ch.layout = r.layout;
    }
    if (status === "active") {
      const q = QMAP[r.question_order[r.solved_count]];
      ch.question = { id: q.id, index: r.solved_count + 1, prompt: q.prompt };
      if (user.role === "admin") ch.question.hint = q.hint;
    }
    return ch;
  });
  return {
    chapters,
    allDone: !current,
    currentNo: current ? current.chapter_no : null,
  };
}

async function deal(user) {
  const general = shuffle(GENERAL_ALL);
  const rows = CHAPTERS.map((c, i) => {
    const specific = QUESTIONS.filter((q) => q.chapter === c.no).map(
      (q) => q.id,
    );
    const order = shuffle([...general.slice(i * 7, i * 7 + 7), ...specific]);
    const letters = [...c.word].map((ch, idx) => ({
      letter: ch,
      real: true,
      wordIndex: idx,
    }));
    while (letters.length < 10) {
      letters.push({
        letter: ALPHABET[Math.floor(Math.random() * ALPHABET.length)],
        real: false,
        wordIndex: null,
      });
    }
    const bag = shuffle(letters);
    const cells = shuffle([...Array(15).keys()]).slice(0, 10);
    const layout = bag.map((b, k) => ({ ...b, cell: cells[k] }));
    return {
      user_id: user.id,
      chapter_no: c.no,
      question_order: order,
      layout,
      solved_count: 0,
      completed: false,
    };
  });
  const { error } = await db()
    .from("chapter_progress")
    .upsert(rows, { onConflict: "user_id,chapter_no", ignoreDuplicates: true });
  if (error) throw new Error(friendly(error));
}

async function getRows(user) {
  const { data, error } = await db()
    .from("chapter_progress")
    .select("*")
    .eq("user_id", user.id)
    .order("chapter_no");
  if (error) throw new Error(friendly(error));
  if (!data || data.length === 0) {
    await deal(user);
    const r = await db()
      .from("chapter_progress")
      .select("*")
      .eq("user_id", user.id)
      .order("chapter_no");
    if (r.error) throw new Error(friendly(r.error));
    return r.data;
  }
  return data;
}

export async function buildState(user) {
  await ensureSeed();
  const base = baseState(user);
  if (!base.gate.open)
    return { ...base, chapters: null, allDone: false, currentNo: null };
  const rows = await getRows(user);
  return { ...base, ...stateFromRows(user, rows) };
}

function logAttempt(row) {
  bg(async () => {
    const { error } = await db().from("question_attempts").insert(row);
    if (error) console.error("[attempts]", error.message);
  });
}

export async function submitAnswer(user, text, questionId, attemptId) {
  if (!gateOpenFor(user.role))
    return { status: 403, body: { error: "Квест откроется 29.12 в 00:00 ✨" } };

  const aid = String(attemptId || "").slice(0, 64);
  if (aid) {
    const { data: rec } = await db()
      .from("answer_receipts")
      .select("verdict")
      .eq("attempt_id", aid)
      .eq("user_id", user.id)
      .maybeSingle();
    if (rec && rec.verdict) {
      const v = { ...rec.verdict };
      delete v.finale;
      return {
        status: 200,
        body: { verdict: v, state: await buildState(user), replayed: true },
      };
    }
  }

  const rows = await getRows(user);
  const current = rows.find((r) => !r.completed);
  if (!current)
    return { status: 400, body: { error: "Весь маршрут уже собран ✦" } };
  const qid = current.question_order[current.solved_count];

  if (
    questionId !== undefined &&
    questionId !== null &&
    Number(questionId) !== qid
  ) {
    return {
      status: 409,
      body: {
        error: "Вопрос уже сменился — экран обновлён, ответь на новый вопрос",
        state: await buildState(user),
      },
    };
  }

  const q = QMAP[qid];
  const raw = String(text ?? "").slice(0, 200);
  const ok = isCorrect(q, raw);
  const meta = CHAPTERS[current.chapter_no - 1];

  const head = `👤 <b>${esc(user.display)}</b> · глава ${current.chapter_no} «${meta.country}»`;
  const qline = `❓ [${current.solved_count + 1}/10] ${esc(q.prompt)}`;
  const aline = `✍️ Ответ: «${esc(raw)}»`;

  let verdict;
  let newRows = rows;

  if (ok) {
    const step = current.layout[current.solved_count];
    const solved = current.solved_count + 1;
    const completed = solved >= 10;
    const [upd] = await Promise.all([
      db()
        .from("chapter_progress")
        .update({
          solved_count: solved,
          completed,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id)
        .eq("chapter_no", current.chapter_no),
      aid
        ? db()
            .from("answer_receipts")
            .upsert(
              {
                attempt_id: aid,
                user_id: user.id,
                verdict: {
                  correct: true,
                  toast: GOOD[0],
                  step: { cell: step.cell, letter: step.letter },
                  solvedCount: solved,
                  completed,
                  chapterNo: current.chapter_no,
                },
              },
              { onConflict: "attempt_id" },
            )
        : Promise.resolve({ error: null }),
    ]);
    if (upd.error) throw new Error(friendly(upd.error));
    logAttempt({
      login: user.display,
      role: user.role,
      chapter_no: current.chapter_no,
      question_id: q.id,
      prompt: q.prompt,
      answer: raw,
      correct: true,
    });
    newRows = rows.map((r) =>
      r.chapter_no === current.chapter_no
        ? { ...r, solved_count: solved, completed }
        : r,
    );
    verdict = {
      correct: true,
      toast: pick(GOOD),
      step: { cell: step.cell, letter: step.letter },
      solvedCount: solved,
      completed,
      chapterNo: current.chapter_no,
    };
    if (completed) {
      verdict.finale = {
        no: current.chapter_no,
        word: meta.word,
        country: meta.country,
        flag: meta.flag,
        accent: meta.accent,
        layout: current.layout,
        message:
          current.chapter_no === 1
            ? "Поздравляю, это наш первый пункт назначения"
            : "Поздравляю, это наш следующий пункт назначения",
        allDone: current.chapter_no === 5,
      };
    }
    tgLog(
      `${head}\n${qline}\n${aline}\n✅ Верно → буква «${step.letter}» на табло · плашка «${verdict.toast}»`,
    );
    if (completed) {
      tgLog(
        `🏁 <b>${esc(user.display)}</b> собрала слово <b>${meta.word}</b>${current.chapter_no < 5 ? ` — открыта глава ${current.chapter_no + 1}` : " — маршрут собран полностью! 🎉"}`,
      );
    }
  } else {
    if (aid) {
      bg(() => {
        void db()
          .from("answer_receipts")
          .upsert(
            {
              attempt_id: aid,
              user_id: user.id,
              verdict: { correct: false, toast: BAD[0] },
            },
            { onConflict: "attempt_id" },
          )
          .then(
            () => {},
            () => {},
          );
      });
    }
    logAttempt({
      login: user.display,
      role: user.role,
      chapter_no: current.chapter_no,
      question_id: q.id,
      prompt: q.prompt,
      answer: raw,
      correct: false,
    });
    verdict = { correct: false, toast: pick(BAD) };
    tgLog(`${head}\n${qline}\n${aline}\n❌ Мимо → плашка «${verdict.toast}»`);
  }

  return {
    status: 200,
    body: {
      verdict,
      state: { ...baseState(user), ...stateFromRows(user, newRows) },
    },
  };
}

export async function resetAdmin(user) {
  const { error } = await db()
    .from("chapter_progress")
    .delete()
    .eq("user_id", user.id);
  if (error) throw new Error(friendly(error));
  bg(() => {
    void db()
      .from("used_questions")
      .delete()
      .eq("user_id", user.id)
      .then(
        () => {},
        () => {},
      );
    void db()
      .from("answer_receipts")
      .delete()
      .eq("user_id", user.id)
      .then(
        () => {},
        () => {},
      );
  });
  tgLog(
    `♻️ <b>${esc(user.display)}</b> сбросил прогресс: все флаги сняты, новая раздача вопросов`,
  );
  return buildState(user);
}
