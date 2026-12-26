import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { db, friendly } from "./db";
import { bg } from "./telegram";

const SECRET = process.env.SESSION_SECRET || "birthday-express-secret";
const sha = (s) => createHash("sha256").update(s).digest("hex");

export const USERS = [
  {
    login: "любимик",
    display: "Любимик",
    role: "girl",
    password: process.env.GIRL_PASSWORD || "0107",
  },
  {
    login: "admin",
    display: "Админ",
    role: "admin",
    password: process.env.ADMIN_PASSWORD || "egor",
  },
];

let _usersReady = false;
const userCache = new Map();
const CACHE_TTL = 300000;

export async function ensureUsers() {
  if (_usersReady) return;
  const results = await Promise.all(
    USERS.map((u) =>
      db()
        .from("app_users")
        .upsert(
          {
            login: u.login,
            role: u.role,
            password_hash: sha(u.login + ":" + u.password + ":" + SECRET),
          },
          { onConflict: "login" },
        ),
    ),
  );
  for (const r of results) if (r.error) throw new Error(friendly(r.error));
  _usersReady = true;
}

export async function login(loginRaw, password) {
  const key = String(loginRaw || "")
    .trim()
    .toLowerCase();
  const u = USERS.find((x) => x.login === key);
  if (!u || String(password || "").trim() !== u.password) return null;
  const { data, error } = await db()
    .from("app_users")
    .select("id,login,role")
    .eq("login", key)
    .single();
  if (error || !data)
    throw new Error(friendly(error || new Error("user missing")));
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 14 * 86400000);
  const ins = await db()
    .from("app_sessions")
    .insert({
      user_id: data.id,
      token_hash: sha(token),
      expires_at: expires.toISOString(),
    });
  if (ins.error) throw new Error(friendly(ins.error));
  bg(() => {
    void db()
      .from("app_sessions")
      .delete()
      .lt("expires_at", new Date().toISOString())
      .then(
        () => {},
        () => {},
      );
  });
  const c = await cookies();
  c.set("bday_token", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 14 * 86400,
  });
  const user = {
    id: data.id,
    login: data.login,
    display: u.display,
    role: u.role,
  };
  userCache.set(sha(token), { user, until: Date.now() + CACHE_TTL });
  return user;
}

export async function currentUser() {
  const c = await cookies();
  const t = c.get("bday_token")?.value;
  if (!t) return null;
  const hash = sha(t);
  const cached = userCache.get(hash);
  if (cached && cached.until > Date.now()) return cached.user;
  const { data, error } = await db()
    .from("app_sessions")
    .select("user_id, expires_at, app_users(id, login, role)")
    .eq("token_hash", hash)
    .maybeSingle();
  if (error) throw new Error(friendly(error));
  if (!data || Date.parse(data.expires_at) < Date.now() || !data.app_users)
    return null;
  const u = data.app_users;
  const meta = USERS.find((x) => x.login === u.login);
  const user = {
    id: u.id,
    login: u.login,
    role: u.role,
    display: meta ? meta.display : u.login,
  };
  userCache.set(hash, { user, until: Date.now() + CACHE_TTL });
  return user;
}

export async function logout() {
  const c = await cookies();
  const t = c.get("bday_token")?.value;
  if (t) {
    userCache.delete(sha(t));
    await db().from("app_sessions").delete().eq("token_hash", sha(t));
  }
  c.delete("bday_token");
}
