/* ---------- Рендер: карточки, коммиты, проекты, контакты, стек ---------- */
"use strict";

import { $, el, pad, fmtDateShort, loadJSON, MOCK_COMMITS } from "./data.js";
import { getCommits, getProjects } from "./api.js";

/* ---------- commits ---------- */

export async function renderCommits(cfg, configLoaded) {
  const box = $("#commits-list");
  if (!box) return;
  if (!configLoaded) {
    box.append(el("p", "load-error", "Коммиты: нет данных (конфигурация не загружена)."));
    return;
  }

  const limit = (cfg.activity && cfg.activity.commitsLimit) || 30;
  let commits;
  if (!cfg.githubUser) {
    commits = MOCK_COMMITS;
  } else {
    try {
      commits = await getCommits(cfg.githubUser, limit);
    } catch (_) {
      box.append(el("p", "load-error", "Не удалось загрузить коммиты (лимит GitHub API или нет сети)."));
      return;
    }
  }

  if (!commits.length) {
    box.append(el("p", "load-error", "Нет публичных коммитов."));
    return;
  }

  commits.slice(0, limit).forEach((c) => {
    const d = new Date(c.date);
    const a = el("a", "commit");
    a.href = c.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.append(
      el("span", "c-date", `${fmtDateShort(c.date)}\n${pad(d.getHours())}:${pad(d.getMinutes())}`),
      (() => {
        const m = el("span", "c-msg", c.message);
        m.title = c.message;
        return m;
      })()
    );
    box.append(a);
  });
}

/* ---------- projects ---------- */

let bgObserver = null;

function loadCardBg(card, url) {
  const img = new Image();
  img.onload = () => {
    card.style.setProperty("--bg-img", `url("${url}")`);
    card.classList.add("has-bg");
  };
  img.src = url;
}

function lazyCardBg(card, url) {
  if (!("IntersectionObserver" in window)) {
    loadCardBg(card, url);
    return;
  }
  if (!bgObserver) {
    bgObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        bgObserver.unobserve(entry.target);
        loadCardBg(entry.target, entry.target.dataset.bg);
      }
    }, { root: $("#scroller"), rootMargin: "400px 0px" });
  }
  card.dataset.bg = url;
  bgObserver.observe(card);
}

function projectCard(p, idx, prefix = "project") {
  const card = el("article", "project");
  const title = el("span", "box-title");
  title.append("[ ", Object.assign(el("span", "accent", `${prefix}-${idx + 1}`)), " ]");
  card.append(title);

  card.append(el("h3", "p-name", p.name || "untitled"));
  // Пустое описание не рендерим: иначе остаётся полоса-подложка без текста.
  const desc = String(p.description || "").trim();
  if (desc) card.append(el("p", "p-desc", desc));

  const foot = el("div", "p-footer");
  const stats = el("div", "p-stats");
  const statWithIcon = (cls, icon, value) => {
    const node = el("span", cls);
    const img = el("img", "stat-icon");
    img.src = icon;
    img.alt = "";
    node.append(img, el("span", "stat-value", String(value)));
    return node;
  };
  stats.append(
    el("span", "star", `★ ${p.stars ?? 0}`),
    statWithIcon("fork", "assets/icons/alt_route.png", p.forks ?? 0),
    statWithIcon("date", "assets/icons/calendar_month.png", p.date || "")
  );
  foot.append(stats);

  if (p.url) {
    const a = el("a", "btn", "[ Open ]");
    a.href = p.url;
    a.target = "_blank";
    a.rel = "noopener";
    foot.append(a);
  }
  card.append(foot);

  if (p.bg) lazyCardBg(card, p.bg);
  return card;
}

export async function renderProjects(cfg, configLoaded) {
  const wrap = $("#pinned");
  const list = $("#pinned-list");
  // Если конфиг не загрузился, сообщение об ошибке уже показано в init - не дублируем его.
  if (!configLoaded || !wrap || !list) return;

  try {
    const { pinned } = await getProjects(cfg);
    if (!pinned.length) {
      list.append(el("p", "load-error", "Закреплённых проектов нет."));
    } else {
      pinned.forEach((p, i) => list.append(projectCard(p, i, "pinned")));
    }
    wrap.hidden = false;
  } catch (e) {
    list.append(el("p", "load-error", "Не удалось загрузить проекты: " + e.message));
    wrap.hidden = false;
  }
}

/* ---------- contacts ---------- */

export async function renderContacts(cfg) {
  const box = $("#contacts-list");
  if (!box) return;
  try {
    const list = await loadJSON(cfg.contactsFile || "data/contacts.json");
    list.forEach((c) => {
      const a = el(c.url ? "a" : "div", "contact");
      if (c.url) {
        a.href = c.url;
        a.target = "_blank";
        a.rel = "noopener";
      }
      const icon = el("span", "c-icon");
      if (c.icon) {
        const img = new Image();
        img.alt = "";
        img.src = c.icon;
        img.onerror = () => img.remove();
        icon.append(img);
      }
      a.append(icon, el("span", "c-name", c.name), el("span", "c-text", c.text || c.url || ""));
      box.append(a);
    });
  } catch (e) {
    box.append(el("p", "load-error", "Не удалось загрузить контакты: " + e.message));
  }
}

/* ---------- stack ---------- */

export async function renderStack(cfg) {
  const box = $("#stack-rows");
  if (!box) return;
  try {
    const groups = await loadJSON(cfg.stackFile || "data/stack.json");
    groups.forEach((group) => {
      const row = el("div", "stack-row");
      row.append(el("span", "stack-label", group.label));
      const list = el("ul", "stack-chips");
      (group.items || []).forEach((item) => {
        const chip = el("li", "chip", item.name);
        if (item.learning) chip.classList.add("learning");
        list.append(chip);
      });
      row.append(list);
      box.append(row);
    });
  } catch (e) {
    box.append(el("p", "load-error", "Не удалось загрузить стек: " + e.message));
  }
}
