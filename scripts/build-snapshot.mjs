#!/usr/bin/env node
// Builds data/snapshot.json with GitHub data so the static page does not need
// to call the GitHub REST API from the browser (and hit its rate limits).
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_REPO_PAGES = 5;
const MAX_EXTERNAL_REPOS = 10;

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = dirname(SCRIPT_DIR);
const CONFIG_PATH = join(ROOT_DIR, "data", "config.json");
const SNAPSHOT_PATH = join(ROOT_DIR, "data", "snapshot.json");

const headers = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "solath-snapshot",
};
if (process.env.GITHUB_TOKEN) {
  headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
}

async function requestJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const snippet = body.replace(/\s+/g, " ").trim().slice(0, 200);
      throw new Error(`GitHub API ${res.status} for ${url}${snippet ? `: ${snippet}` : ""}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOwnedRepos(user) {
  const all = [];
  for (let page = 1; page <= MAX_REPO_PAGES; page++) {
    const url =
      `${API}/users/${encodeURIComponent(user)}/repos` +
      `?sort=pushed&per_page=100&page=${page}`;
    console.log(`Fetching owned repositories page ${page}...`);
    const chunk = await requestJson(url);
    if (!Array.isArray(chunk)) {
      throw new Error(`Expected an array of repositories on page ${page}`);
    }
    all.push(...chunk);
    if (chunk.length < 100) break;
  }
  return all;
}

async function fetchSearchCommits(user) {
  const url =
    `${API}/search/commits?q=${encodeURIComponent(`author:${user}`)}` +
    `&sort=author-date&order=desc&per_page=100`;
  console.log("Fetching commit search results...");
  try {
    const body = await requestJson(url);
    const items = Array.isArray(body?.items) ? body.items : [];
    // Храним только поля, которые использует сайт: полный ответ весит ~700 КБ.
    return items.map((item) => ({
      html_url: item.html_url || "",
      commit: {
        author: { date: item.commit?.author?.date || null },
        committer: { date: item.commit?.committer?.date || null },
        message: (item.commit?.message || "").split("\n")[0],
      },
      repository: { full_name: item.repository?.full_name || "" },
    }));
  } catch (err) {
    console.warn(`Warning: commit search failed; continuing with an empty list (${err.message})`);
    return [];
  }
}

function collectExternalNames(config, repos, user, searchCommits = []) {
  const owner = user.toLowerCase();
  const owned = new Set(
    repos.map((repo) => `${owner}/${String(repo.name ?? "").toLowerCase()}`)
  );
  const names = new Set();
  const projects = config.projects || {};
  const add = (value) => {
    const name = String(value ?? "").trim();
    if (!name.includes("/")) return;
    if (owned.has(name.toLowerCase())) return;
    const parts = name.split("/");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return;
    names.add(name);
  };
  (Array.isArray(projects.pinned) ? projects.pinned : []).forEach(add);
  (Array.isArray(projects.only) ? projects.only : []).forEach(add);
  // Репозитории, где пользователь контрибьютер: нужны для includeContributions.
  searchCommits.forEach((item) => add(item?.repository?.full_name));
  return [...names].slice(0, MAX_EXTERNAL_REPOS);
}

async function fetchExternalRepos(names) {
  const external = [];
  for (const name of names) {
    const [owner, repo] = name.split("/");
    const url = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    try {
      console.log(`Fetching external repository ${owner}/${repo}...`);
      external.push(await requestJson(url));
    } catch (err) {
      console.warn(`Skipping external repository ${name} (${err.message})`);
    }
  }
  return external;
}

async function writeSnapshot({ user, repos, searchCommits, externalRepos }) {
  const snapshot = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    user,
    repos,
    searchCommits,
    externalRepos,
  };
  await writeFile(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2) + "\n", "utf8");
  console.log(`Wrote ${SNAPSHOT_PATH}`);
  return snapshot;
}

async function main() {
  let config;
  try {
    config = JSON.parse(await readFile(CONFIG_PATH, "utf8"));
  } catch (err) {
    console.error(`Failed to read or parse ${CONFIG_PATH}: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  const user =
    typeof config.githubUser === "string" ? config.githubUser.trim() : "";

  if (!user) {
    console.log("config.githubUser is empty; writing a snapshot with empty arrays.");
    await writeSnapshot({
      user: "",
      repos: [],
      searchCommits: [],
      externalRepos: [],
    });
    return;
  }

  let repos;
  try {
    repos = await fetchOwnedRepos(user);
  } catch (err) {
    console.error(`Failed to fetch owned repositories: ${err.message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Fetched ${repos.length} owned repositories.`);

  const searchCommits = await fetchSearchCommits(user);
  console.log(`Fetched ${searchCommits.length} commit search results.`);

  const externalNames = collectExternalNames(config, repos, user, searchCommits);
  const externalRepos = await fetchExternalRepos(externalNames);
  console.log(`Fetched ${externalRepos.length} external repositories.`);

  await writeSnapshot({ user, repos, searchCommits, externalRepos });
}

main().catch((err) => {
  console.error(`Unexpected error: ${err.stack || err.message}`);
  process.exitCode = 1;
});
