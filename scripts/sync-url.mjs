import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const txt = fs.readFileSync(path.join(root, ".env.local"), "utf8");
const m = txt.match(/^\s*SUPABASE_URL\s*=\s*(.+)$/m);
if (!m) {
  console.error("В .env.local нет строки SUPABASE_URL");
  process.exit(1);
}

let raw = m[1].trim().replace(/^["']|["']$/g, "");
raw = raw.replace(/[\s\u200b-\u200d\ufeff\u00a0\u2060\u00ad]/g, "");
let origin;
try {
  origin = new URL(raw).origin;
} catch {
  console.error("SUPABASE_URL некорректен:", raw);
  process.exit(1);
}
const host = new URL(origin).host;

const r = await fetch(
  "https://dns.google/resolve?name=" + encodeURIComponent(host) + "&type=A",
  { headers: { accept: "application/dns-json" } },
);
const j = await r.json();
const ok = (j.Answer || []).some((a) => a.type === 1);
if (j.Status === 3 || !ok) {
  console.error("Хост " + host + " не существует в DNS (NXDOMAIN).");
  console.error(
    "Открой дашборд Supabase → Overview проекта → кнопка Copy у URL → вставь в строку SUPABASE_URL файла .env.local (путь /rest/v1/ можно оставить) → повтори команду.",
  );
  process.exit(1);
}
fs.writeFileSync(
  path.join(root, "supabase-url.json"),
  JSON.stringify({ origin }, null, 2) + "\n",
);
console.log("supabase-url.json записан:", origin);
