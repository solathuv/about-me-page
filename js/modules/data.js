/* ---------- Данные: DOM-хелперы, загрузка JSON и снапшота ---------- */
"use strict";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

export const pad = (n) => String(n).padStart(2, "0");

// Демо-данные: показываются, если в data/config.json пустой githubUser.
export const MOCK_COMMITS = [
  { date: "2026-01-03T12:00:00", message: "feat: пример коммита", repo: "demo/repo", url: "#" },
  { date: "2026-01-02T18:30:00", message: "fix: пример исправления", repo: "demo/repo", url: "#" },
  { date: "2026-01-01T09:15:00", message: "chore: первый коммит", repo: "demo/repo", url: "#" },
];

export function fmtDateShort(iso) {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

async function fetchJSON(path, timeout = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);
  try {
    const res = await fetch(path, { cache: "no-store", signal: ac.signal });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function loadJSON(path) {
  return fetchJSON(path);
}

/* Снапшот готовит .github/workflows/snapshot.yml.
   Если файла нет или схема не совпала - работаем через GitHub API. */
export async function loadSnapshot() {
  try {
    const snap = await fetchJSON("data/snapshot.json");
    if (!snap || snap.schema !== 1 || !Array.isArray(snap.repos)) return null;
    return snap;
  } catch (_) {
    return null;
  }
}
