/* ---------- Точка входа: связывает данные, API, рендер и UI ---------- */
"use strict";

import { $, el, loadJSON, loadSnapshot } from "./modules/data.js";
import { setSnapshot } from "./modules/api.js";
import { renderCommits, renderProjects, renderContacts, renderStack } from "./modules/render.js";
import { startClock, initNav, initReveal, initAscii, initActivityGraph } from "./modules/ui.js";

async function init() {
  const siteTitle = $("#site-title");
  const logo = $("#logo");
  const badge = $("#badge");
  const initialText = {
    title: siteTitle.textContent,
    logo: logo.textContent,
    badge: badge.textContent,
  };

  startClock();
  initNav();
  initReveal();

  // Снапшот и конфиг грузим параллельно, каждый со своим таймаутом.
  const [snapshot, config] = await Promise.all([
    loadSnapshot(),
    loadJSON("data/config.json").then((data) => ({ data, ok: true })).catch(() => ({ data: {}, ok: false })),
  ]);

  if (snapshot) setSnapshot(snapshot);

  const cfg = config.data;
  const configLoaded = config.ok;
  if (!configLoaded) {
    const msg = location.protocol === "file:"
      ? "Открой сайт через локальный сервер. Браузер блокирует JSON при file://"
      : "Не удалось загрузить data/config.json";
    $("#pinned-list").append(el("p", "load-error", msg));
  }

  if (cfg.title) {
    document.title = cfg.title;
    if (cfg.title !== initialText.title) {
      siteTitle.textContent = cfg.title;
    }
  }
  if (cfg.logo && cfg.logo !== initialText.logo) {
    logo.textContent = cfg.logo;
  }
  if (cfg.subtitle && cfg.subtitle !== initialText.badge) {
    badge.textContent = cfg.subtitle;
  }

  initAscii(cfg);
  initActivityGraph();
  renderStack(cfg);
  renderCommits(cfg, configLoaded);
  renderProjects(cfg, configLoaded);
  renderContacts(cfg);
}

init();
