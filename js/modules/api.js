/* ---------- GitHub API: единый слой запросов и кэша ----------
   - один кэш с версией схемы;
   - таймауты и типизированные ошибки;
   - ограничение числа и параллельности запросов;
   - дедупликация одинаковых запросов;
   - поддержка готового снапшота data/snapshot.json. */
"use strict";

import { fmtDateShort } from "./data.js";

const CACHE_SCHEMA = 1;
const CACHE_PREFIX = `solath:gh:v${CACHE_SCHEMA}:`;
const LEGACY_PREFIXES = [
  "gh-search-commits-",
  "gh-events-",
  "gh-commits-",
  "gh-repos-",
  "gh-repo-",
];

const CACHE_TTL = 10 * 60 * 1000;
const REPOS_TTL = 6 * 60 * 60 * 1000;

const PER_PAGE = 100;
const MAX_PAGES = 5;
const MAX_EXTERNAL = 10;
const MAX_REQUESTS = 24;
const MAX_CONCURRENT = 3;
const MIN_GAP_MS = 250;
const TIMEOUT_MS = 8000;
export const PINNED_BG_PATH = "assets/bg_site/image.png";
const HEADERS = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};

export class ApiError extends Error {
  constructor(message, kind = "http", status = 0, url = "") {
    super(message);
    this.name = "ApiError";
    this.kind = kind; // http | timeout | network | ratelimit | parse | limit
    this.status = status;
    this.url = url;
  }
}

/* ---------- cache ---------- */

function cacheKey(key) {
  return CACHE_PREFIX + key;
}

export function readCache(key) {
  try {
    const raw = localStorage.getItem(cacheKey(key));
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || entry.v !== CACHE_SCHEMA || typeof entry.t !== "number") return null;
    return entry;
  } catch (_) {
    return null;
  }
}

function writeCache(key, data) {
  try {
    localStorage.setItem(cacheKey(key), JSON.stringify({ v: CACHE_SCHEMA, t: Date.now(), data }));
  } catch (_) { /* private mode / quota */ }
}

// Убираем кэш старых версий схемы и ключи старого формата.
(function pruneCache() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k) continue;
      if ((k.startsWith("solath:gh:") && !k.startsWith(CACHE_PREFIX)) ||
          LEGACY_PREFIXES.some((p) => k.startsWith(p))) {
        localStorage.removeItem(k);
      }
    }
  } catch (_) { /* ignore */ }
})();

/* ---------- ограничитель запросов ---------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let active = 0;
let lastStart = 0;
let networkCount = 0;
const waiters = [];

async function acquire() {
  while (active >= MAX_CONCURRENT) {
    await new Promise((r) => waiters.push(r));
  }
  const gap = lastStart + MIN_GAP_MS - Date.now();
  if (gap > 0) await sleep(gap);
  active++;
  lastStart = Date.now();
}

function release() {
  active--;
  const next = waiters.shift();
  if (next) next();
}

/* ---------- запросы ---------- */

async function fetchOnce(url) {
  if (networkCount >= MAX_REQUESTS) {
    throw new ApiError("Лимит запросов GitHub на страницу исчерпан", "limit", 0, url);
  }
  networkCount++;
  await acquire();

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: ac.signal });
    if (!res.ok) {
      let kind = "http";
      if (res.status === 429 || res.status === 403) {
        const remaining = res.headers.get("x-ratelimit-remaining");
        if (res.status === 429 || remaining === "0") kind = "ratelimit";
      }
      throw new ApiError(`GitHub ${res.status}: ${url}`, kind, res.status, url);
    }
    try {
      return await res.json();
    } catch (_) {
      throw new ApiError(`Некорректный JSON от GitHub: ${url}`, "parse", res.status, url);
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e && e.name === "AbortError") {
      throw new ApiError(`Таймаут запроса: ${url}`, "timeout", 0, url);
    }
    throw new ApiError(`Сеть недоступна: ${url}`, "network", 0, url);
  } finally {
    clearTimeout(timer);
    release();
  }
}

// Одинаковые URL в пределах страницы выполняются один раз.
const inflight = new Map();

function requestJSON(url) {
  if (inflight.has(url)) return inflight.get(url);
  const p = fetchOnce(url).finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

function isTransient(e) {
  if (!(e instanceof ApiError)) return false;
  return e.kind === "ratelimit" ||
    e.kind === "timeout" ||
    e.kind === "network" ||
    e.kind === "limit" ||
    (e.kind === "http" && e.status >= 500);
}

async function cachedRequest(key, url, ttl = CACHE_TTL) {
  const cached = readCache(key);
  if (cached && Date.now() - cached.t < ttl) return cached.data;

  // Устаревшие данные - только запасной вариант при временной ошибке.
  // При успехе timestamp обновляется, при ошибке - нет.
  const stale = cached ? cached.data : undefined;
  try {
    const data = await requestJSON(url);
    writeCache(key, data);
    return data;
  } catch (e) {
    if (stale !== undefined && isTransient(e)) return stale;
    throw e;
  }
}

/* ---------- снапшот ---------- */

let snapshot = null;

export function setSnapshot(data) {
  snapshot = data;
}

/* ---------- высокоуровневые функции ---------- */

export function normalizeCommit(c, fallbackRepo = "") {
  const info = c.commit || {};
  return {
    date: (info.author && info.author.date) || (info.committer && info.committer.date) || "",
    message: (info.message || "").split("\n")[0],
    repo: (c.repository && c.repository.full_name) || fallbackRepo,
    url: c.html_url || "",
  };
}

async function getSearchCommits(user, perPage = PER_PAGE) {
  if (snapshot && Array.isArray(snapshot.searchCommits)) return snapshot.searchCommits;

  const data = await cachedRequest(
    `search-commits:${user}:${perPage}`,
    `https://api.github.com/search/commits?q=${encodeURIComponent(`author:${user}`)}&sort=author-date&order=desc&per_page=${perPage}`,
    REPOS_TTL
  );
  return (data && data.items) || [];
}

async function getCommitsFromEvents(user, limit) {
  const events = await cachedRequest(
    `events:${user}`,
    `https://api.github.com/users/${encodeURIComponent(user)}/events/public?per_page=50`,
    CACHE_TTL
  );

  const repos = [];
  for (const ev of events || []) {
    if (ev.type !== "PushEvent") continue;
    if (!repos.includes(ev.repo.name)) repos.push(ev.repo.name);
  }

  const out = [];
  // Ограничиваем веер запросов: не больше 5 репозиториев из событий.
  for (const repo of repos.slice(0, 5)) {
    let list;
    try {
      list = await cachedRequest(
        `commits:${repo}:${user}:${limit}`,
        `https://api.github.com/repos/${repo}/commits?author=${encodeURIComponent(user)}&per_page=${limit}`,
        CACHE_TTL
      );
    } catch (_) {
      continue;
    }
    for (const c of list || []) {
      out.push({
        ...normalizeCommit(c, repo),
        url: c.html_url || `https://github.com/${repo}/commit/${c.sha}`,
      });
    }
  }

  out.sort((a, b) => new Date(b.date) - new Date(a.date));
  return out.slice(0, limit);
}

export async function getCommits(user, limit) {
  try {
    const items = await getSearchCommits(user);
    const out = items.map((c) => normalizeCommit(c)).slice(0, limit);
    // Со снапшотом сеть не трогаем: пустой список означает "коммитов нет".
    return snapshot ? out : (out.length ? out : await getCommitsFromEvents(user, limit));
  } catch (_) {
    return getCommitsFromEvents(user, limit);
  }
}

export async function getOwnedRepos(user) {
  if (snapshot && Array.isArray(snapshot.repos)) return snapshot.repos;

  const all = [];
  // GitHub отдаёт максимум 100 за страницу: идём по страницам, пока не кончатся.
  for (let page = 1; page <= MAX_PAGES; page++) {
    const chunk = await cachedRequest(
      `repos:${user}:${page}`,
      `https://api.github.com/users/${encodeURIComponent(user)}/repos?sort=pushed&per_page=${PER_PAGE}&page=${page}`,
      REPOS_TTL
    );
    if (!Array.isArray(chunk)) throw new ApiError("GitHub вернул некорректный ответ", "parse");
    all.push(...chunk);
    if (chunk.length < PER_PAGE) break;
  }
  return all;
}

const fullNameOf = (r) => String(r.full_name || r.name || "");

async function getExternalRepos(names) {
  const out = [];
  const snapList = snapshot && Array.isArray(snapshot.externalRepos) ? snapshot.externalRepos : [];
  let live = 0;

  for (const name of names) {
    const lower = String(name).toLowerCase();
    const fromSnap = snapList.find((r) => fullNameOf(r).toLowerCase() === lower);
    if (fromSnap) {
      out.push(fromSnap);
      continue;
    }
    if (live >= MAX_EXTERNAL) continue;

    const [ownerName, repoName] = String(name).split("/");
    if (!ownerName || !repoName) continue;

    live++;
    try {
      const r = await cachedRequest(
        `repo:${lower}`,
        `https://api.github.com/repos/${encodeURIComponent(ownerName)}/${encodeURIComponent(repoName)}`,
        REPOS_TTL
      );
      if (r && r.name && r.html_url) out.push(r);
    } catch (_) { /* репозиторий удалён/приватный - пропускаем */ }
  }
  return out;
}

function toProject(r) {
  return {
    name: r.name,
    description: r.description || "",
    stars: r.stargazers_count,
    forks: r.forks_count,
    date: fmtDateShort(r.pushed_at),
    url: r.html_url,
  };
}

export async function getProjects(cfg) {
  const src = cfg.projects || {};
  const user = cfg.githubUser;
  if (!user) throw new Error("githubUser не задан");

  const repos = await getOwnedRepos(user);

  const fullName = (r) => String(r.full_name || `${user}/${r.name}`).toLowerCase();
  const owner = user.toLowerCase();
  // /users/:user/repos отдаёт только репозитории, которыми пользователь владеет.
  const owned = new Set(repos.map((r) => `${owner}/${r.name.toLowerCase()}`));

  // Репозитории, где пользователь контрибьютер, а не создатель:
  // явно указанные в pinned/only как "owner/name" + найденные по коммитам.
  const extraNames = new Set();
  const collect = (n) => {
    const name = String(n || "");
    if (name.includes("/") && !owned.has(name.toLowerCase())) extraNames.add(name);
  };
  (src.pinned || []).forEach(collect);
  (src.only || []).forEach(collect);

  if (src.includeContributions !== false) {
    try {
      const items = await getSearchCommits(user);
      items.forEach((c) => {
        const full = c.repository && c.repository.full_name;
        if (full && !owned.has(full.toLowerCase())) collect(full);
      });
    } catch (_) { /* search API может быть недоступен - останутся только пиннед */ }
  }

  const external = await getExternalRepos([...extraNames]);

  const pool = [...repos, ...external].filter(
    (r, i, arr) => arr.findIndex((x) => fullName(x) === fullName(r)) === i
  );
  const find = (name) => {
    const key = String(name).toLowerCase();
    return pool.find((r) => r.name.toLowerCase() === key || fullName(r) === key);
  };
  const pinned = (src.pinned || []).map(find).filter(Boolean);
  const pinnedFull = new Set(pinned.map(fullName));

  let list = pool.filter((r) => {
    if (pinnedFull.has(fullName(r))) return false;
    // Для чужих репозиториев fork не должен их скрывать.
    if (!owned.has(fullName(r))) return true;
    return !r.fork || src.includeForks;
  });
  list.sort((a, b) => new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0));
  if (src.only && src.only.length) {
    list = src.only
      .map((n) => list.find((r) => fullName(r) === String(n).toLowerCase() || r.name.toLowerCase() === String(n).toLowerCase()))
      .filter(Boolean);
  } else if (Number(src.limit) > 0) {
    // limit: 0 или отсутствие - показать все проекты.
    list = list.slice(0, Number(src.limit));
  }

  const bgUrl = (r) => {
    const branch = String(r.default_branch || "main").split("/").map(encodeURIComponent).join("/");
    const repo = r.full_name || `${user}/${r.name}`;
    return `https://raw.githubusercontent.com/${repo}/${branch}/${PINNED_BG_PATH}`;
  };
  return {
    pinned: pinned.map((r) => ({ ...toProject(r), bg: bgUrl(r) })),
    rest: list.map(toProject),
  };
}
