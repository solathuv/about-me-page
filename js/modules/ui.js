/* ---------- UI: часы, навигация, появление секций, ASCII, график ---------- */
"use strict";

import { $, pad } from "./data.js";

/* ---------- clock ---------- */

export function startClock() {
  const dEl = $("#clock-date");
  const tEl = $("#clock-time");
  if (!dEl || !tEl) return;
  const tick = () => {
    const n = new Date();
    dEl.textContent = `${pad(n.getDate())}/${pad(n.getMonth() + 1)}/${n.getFullYear()}`;
    tEl.textContent = `${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`;
  };
  tick();
  setInterval(tick, 1000);
}

/* ---------- nav ---------- */

export function initNav() {
  const scroller = $("#scroller");
  const links = [...document.querySelectorAll("#nav a")];
  const sections = links.map((a) => document.getElementById(a.dataset.target));

  links.forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const target = document.getElementById(a.dataset.target);
      scroller.scrollTo({ top: target.offsetTop, behavior: "smooth" });
      history.replaceState(null, "", "#" + a.dataset.target);
    });
  });

  const onScroll = () => {
    const pos = scroller.scrollTop + scroller.clientHeight * 0.35;
    let idx = 0;
    sections.forEach((s, i) => { if (s.offsetTop <= pos) idx = i; });
    const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 8;
    if (atBottom) idx = sections.length - 1;
    links.forEach((l, i) => {
      l.classList.toggle("active", i === idx);
      if (i === idx) l.setAttribute("aria-current", "true");
      else l.removeAttribute("aria-current");
    });

    const hint = document.querySelector(".scroll-hint");
    if (hint) hint.classList.toggle("hidden", atBottom);
  };
  scroller.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  if (location.hash) {
    const t = document.getElementById(location.hash.slice(1));
    if (t) scroller.scrollTo({ top: t.offsetTop, behavior: "auto" });
  }
}

/* ---------- reveal ---------- */

export function initReveal() {
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const scroller = $("#scroller");
  const top = [$(".frame-label-top"), $("#nav"), $(".hero")].filter(Boolean);
  const sections = [...document.querySelectorAll(".section:not(.section-title)")];
  const groups = [...top, ...sections];

  groups.forEach((node) => node.classList.add("reveal"));

  if (!("IntersectionObserver" in window)) {
    groups.forEach((node) => node.classList.add("is-revealed"));
    return;
  }

  // Верхняя часть страницы появляется после заставки (js/boot.js), с небольшой задержкой между блоками.
  const bootReady = (window.SolathBoot && window.SolathBoot.revealed) || Promise.resolve();
  bootReady.then(() => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        top.forEach((node, i) => {
          node.style.setProperty("--reveal-delay", `${i * 70}ms`);
          node.classList.add("is-revealed");
        });
      });
    });
  });

  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-revealed");
      io.unobserve(entry.target);
    }
  }, {
    root: scroller,
    threshold: 0.01,
    rootMargin: "0px 0px -8% 0px",
  });

  sections.forEach((section) => io.observe(section));
}

/* ---------- ASCII: встроенная анимация Title ---------- */

async function initTitleAscii(slot) {
  const raw = window.ASCII_TITLE;
  if (!raw) return;

  const parseGrid = (src) => {
    const rows = [[]];
    let color = "#B39BFB";
    const re = /<([0-9a-fA-F]{6})>|[\s\S]/g;
    let m;
    while ((m = re.exec(src))) {
      if (m[1]) {
        color = `#${m[1]}`;
        continue;
      }
      const ch = m[0];
      if (ch === "\n") {
        rows.push([]);
      } else {
        rows[rows.length - 1].push([ch, color]);
      }
    }
    return rows;
  };

  const frames = raw
    .split(/^=====\s*$/m)
    .map((f) => f.replace(/^\n+|\n+$/g, ""))
    .filter((f) => f.length)
    .map(parseGrid)
    .map((grid) => {
      const text = (row) => row.map(([ch]) => ch).join("").trim();
      while (grid.length) {
        const tail = text(grid[grid.length - 1]);
        if (tail === "" || tail === ";r") grid.pop();
        else break;
      }
      return grid;
    });
  if (!frames.length) return;

  const rows = frames.reduce((m, g) => Math.max(m, g.length), 0);
  const W = frames.reduce(
    (m, g) => g.reduce((n, r) => Math.max(n, r.length), m),
    0
  );

  const FS = 16;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const LH = FS * 1.05;

  await (document.fonts ? document.fonts.ready : Promise.resolve());

  const cv = document.createElement("canvas");
  cv.className = "title-ascii-canvas";
  cv.setAttribute("role", "img");
  cv.setAttribute("aria-label", "Анимированный ASCII-логотип SOLATH");
  slot.textContent = "";
  slot.append(cv);

  const ctx = cv.getContext("2d");
  ctx.font = `${FS}px "JetBrains Mono", ui-monospace, monospace`;
  const CW = ctx.measureText("M").width;
  const bw = Math.ceil(W * CW * dpr);
  const bh = Math.ceil(rows * LH * dpr);
  cv.width = bw;
  cv.height = bh;
  ctx.font = `${FS * dpr}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textBaseline = "top";

  const aspect = bw / bh;
  const fit = () => {
    const box = slot.getBoundingClientRect();
    if (!box.width || !box.height) return;
    let w = box.width;
    let h = w / aspect;
    if (h > box.height) {
      h = box.height;
      w = h * aspect;
    }
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
  };

  const draw = (idx) => {
    ctx.clearRect(0, 0, bw, bh);
    const grid = frames[idx];
    for (let y = 0; y < grid.length; y++) {
      const row = grid[y];
      for (let x = 0; x < row.length; x++) {
        const [ch, color] = row[x];
        if (ch === " ") continue;
        ctx.fillStyle = color;
        ctx.fillText(ch, x * CW * dpr, y * LH * dpr);
      }
    }
  };

  fit();
  window.addEventListener("resize", fit);

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    draw(0);
    return;
  }

  const FRAME_MS = 110;
  let idx = 0;
  let last = 0;
  let raf = 0;
  let running = false;
  const tick = (t) => {
    if (!running) return;
    if (!last) last = t;
    if (t - last >= FRAME_MS) {
      last = t;
      idx = (idx + 1) % frames.length;
      draw(idx);
    }
    raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (running) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(raf);
  };

  draw(0);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) start();
      else stop();
    }, { threshold: 0.05 }).observe(slot);
  } else {
    start();
  }
}

/* ---------- ASCII: слоты из data/config.json ---------- */

export async function initAscii(cfg) {
  const slots = document.querySelectorAll(".ascii-slot");
  for (const slot of slots) {
    const name = slot.dataset.slot;
    const conf = cfg.ascii && cfg.ascii[name];
    if (!conf || !conf.file) {
      if (slot.dataset.canvas) {
        if (slot.dataset.canvas === "title") initTitleAscii(slot);
        else if (window.AsciiAbout) window.AsciiAbout.init(slot);
        continue;
      }
      slot.classList.add("empty");
      slot.dataset.label = `[ ascii: ${name} ]`;
      continue;
    }
    try {
      const res = await fetch(conf.file, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      const frames = (await res.text())
        .split(/^=====\s*$/m)
        .map((f) => f.replace(/^\n|\n$/g, ""));
      if (!frames.length) throw new Error("empty");
      slot.textContent = frames[0];

      if (frames.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        let i = 0;
        const ms = 1000 / (conf.fps || 10);
        let timer = 0;
        const start = () => {
          if (timer) return;
          timer = setInterval(() => {
            i = (i + 1) % frames.length;
            slot.textContent = frames[i];
          }, ms);
        };
        const stop = () => { clearInterval(timer); timer = 0; };

        if ("IntersectionObserver" in window) {
          new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting) start();
            else stop();
          }, { threshold: 0.05 }).observe(slot);
        } else {
          start();
        }
      }
    } catch (_) {
      slot.classList.add("empty");
      slot.dataset.label = `[ ascii: ${name} - файл не найден ]`;
    }
  }
}

/* ---------- activity graph ---------- */

export function initActivityGraph() {
  const wrap = $(".activity-graph");
  const img = wrap && $("img", wrap);
  if (!img) return;
  const toStart = () => { wrap.scrollLeft = 0; };
  if (img.complete) toStart();
  else img.addEventListener("load", toStart, { once: true });
}

