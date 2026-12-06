/* ---------- ASCII: about (canvas) ----------
   Порт анимации ".NET ASCII": 120x48 символов, рисуются на canvas,
   поэтому сохраняются цвета и плавность. Если в config.ascii.about
   указан файл, он имеет приоритет (см. initAscii в main.js). */
window.AsciiAbout = (() => {
  "use strict";

  async function init(slot) {
    if (slot.querySelector("canvas")) return;

    const cv = document.createElement("canvas");
    cv.className = "about-ascii-canvas";
    cv.setAttribute("role", "img");
    cv.setAttribute("aria-label", "Анимированный ASCII-пейзаж .NET");
    slot.append(cv);

    const ctx = cv.getContext("2d");
    if (!ctx) return;

    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (_) { /* ignore */ }
    }

    const W = 120, H = 48, FS = 16;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const font = `${FS}px "JetBrains Mono", "Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace`;
    ctx.font = font;
    const CW = ctx.measureText("M").width;
    const LH = FS * 1.05;
    cv.width = Math.ceil(W * CW * dpr);
    cv.height = Math.ceil(H * LH * dpr);

    // Кадровые буферы: плоские массивы W*H (индекс = y*W+x),
    // создаются один раз, на каждом кадре только очищаются.
    const C = new Array(W * H);
    const K = new Array(W * H);
    const DEFAULT_COLOR = "#fff";

    const setc = (x, y, ch, col) => {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = y * W + x;
      C[i] = ch; K[i] = col;
    };
    const g = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
    const hash = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 7;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const edge = (x) => Math.max(0, 12 - x) * 0.6 + Math.max(0, x - 108) * 0.6;
    const topB = (x) => Math.min(44, 43 - 8 * g(x, 27, 11) - 8 * g(x, 100, 13) - 3 * g(x, 64, 28) + edge(x));
    const topF = (x) => Math.min(44, 43 - 2 * g(x, 62, 32) - 1.2 * Math.sin(x * 0.2 + 1) + edge(x));

    const FONT = {
      N: ["10001", "11001", "10101", "10101", "10011", "10001", "10001"],
      E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
      T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    };
    const letters = [["N", 44], ["E", 62], ["T", 80]];

    const stars = [];
    for (let i = 0; i < 26; i++) stars.push({ x: Math.floor(rnd() * W), y: Math.floor(rnd() * 14), p: rnd() * 6 });

    const cloudShape = [
      "     _  _         ",
      "   _( )( )__      ",
      " _(          )_   ",
      "(______________)  ",
    ];
    const clouds = [{ x: 14, y: 11, v: 1.6 }, { x: 88, y: 18, v: 0.9 }];

    const leaves = [];
    for (let i = 0; i < 5; i++) {
      leaves.push({ x: 15 + rnd() * 90, y: rnd() * 35, vx: 0.5 + rnd() * 0.6, vy: 1.1 + rnd() * 0.9, p: rnd() * 6 });
    }

    const greens = ["#2f6b45", "#3f7a46", "#4f8f4f", "#6aa75d"];
    const blades = [];
    for (let x = 10; x <= 110; x += 1 + Math.floor(rnd() * 3)) {
      blades.push({ x, h: 3 + Math.floor(rnd() * 6), p: rnd() * 6, col: greens[Math.floor(rnd() * 4)], lean: 0.8 + rnd() * 0.8, leaf: false });
    }
    [[20, 14], [36, 11], [96, 16], [105, 11], [88, 8], [24, 9]].forEach(([x, h]) => {
      blades.push({ x, h, p: rnd() * 6, col: "#5c9a57", lean: 1.1, leaf: true });
    });

    const flowers = [[31, 43], [54, 42], [88, 43], [78, 41], [40, 42]];

    function frame(t) {
      C.fill(" ");
      K.fill(DEFAULT_COLOR);

      // small stars
      stars.forEach((s) => {
        const v = Math.sin(t * 1.5 + s.p);
        if (v > 0.2) setc(s.x, s.y, v > 0.8 ? "+" : ".", v > 0.8 ? "#9a96d6" : "#4e4b78");
      });

      // big sparkle
      const sp = (Math.sin(t * 2) + 1) / 2;
      setc(93, 9, sp > 0.3 ? "*" : ".", "#b8a9f0");
      if (sp > 0.6) {
        setc(92, 9, "-", "#9c8fe0"); setc(94, 9, "-", "#9c8fe0");
        setc(93, 8, "|", "#9c8fe0"); setc(93, 10, "|", "#9c8fe0");
      }
      if (sp > 0.9) { setc(93, 7, ".", "#7d72c0"); setc(93, 11, ".", "#7d72c0"); }

      // ring
      for (let a = 0; a < Math.PI * 2; a += 0.018) {
        const x = 60 + 30 * Math.cos(a), y = 22 + 14 * Math.sin(a);
        const p = 0.5 + 0.5 * Math.sin(a * 4 - t * 2.2);
        setc(x, y, p > 0.66 ? "O" : p > 0.33 ? "o" : ".", p > 0.66 ? "#c9bdf7" : p > 0.33 ? "#9c8fe0" : "#6a5fb0");
      }

      // clouds
      clouds.forEach((c) => {
        const ox = ((c.x + c.v * t + 20) % (W + 40)) - 20;
        cloudShape.forEach((row, j) => {
          for (let i = 0; i < row.length; i++) {
            if (row[i] !== " ") setc(ox + i, c.y + j, row[i], "#7f8596");
          }
        });
      });

      // back hill
      for (let x = 0; x < W; x++) {
        const tp = Math.ceil(topB(x));
        for (let y = tp; y <= 44; y++) {
          const h = hash(x, y);
          setc(x, y, y === tp ? "^" : h < 3 ? ":" : h < 5 ? ";" : ".", "#1f4a33");
        }
      }

      // letters
      const sweep = (t * 38) % 220 - 50;
      letters.forEach(([L, x0]) => {
        FONT[L].forEach((row, ry) => {
          for (let rx = 0; rx < 5; rx++) {
            if (row[rx] !== "1") continue;
            for (let dy = 0; dy < 2; dy++) {
              for (let dx = 0; dx < 3; dx++) {
                const x = x0 + rx * 3 + dx, y = 27 + ry * 2 + dy;
                const d = Math.abs((x + y * 2) - sweep);
                setc(x, y, d < 5 ? "@" : d < 11 ? "%" : "#", d < 5 ? "#ffffff" : d < 11 ? "#f6ece6" : "#e9ddd5");
              }
            }
          }
        });
      });

      // dot
      for (let y = -2; y <= 2; y++) {
        for (let x = -5; x <= 5; x++) {
          if ((x / 5) ** 2 + (y / 2.3) ** 2 <= 1) setc(33 + x, 38 + y, "@", "#fbf3ee");
        }
      }

      // front hill
      for (let x = 0; x < W; x++) {
        const tp = Math.ceil(topF(x));
        for (let y = tp; y <= 44; y++) {
          const h = hash(x, y);
          setc(x, y, y === tp ? "~" : h < 3 ? "%" : h < 5 ? "#" : "=", "#3f7a46");
        }
      }

      // grass
      const gust = Math.sin(t * 0.6) * 1.2;
      blades.forEach((b) => {
        const base = Math.ceil(topF(b.x));
        const off = (k) => Math.round((Math.sin(t * 1.4 + b.p) * 1.4 + gust) * b.lean * (k / b.h) ** 2 * (b.leaf ? 1.6 : 1));
        for (let k = 0; k < b.h; k++) {
          const o = off(k), dx = off(k + 1) - o, y = base - 1 - k;
          let ch = dx > 0 ? "/" : dx < 0 ? "\\" : "|";
          if (k === b.h - 1) ch = b.leaf ? "*" : "^";
          setc(b.x + o, y, ch, b.col);
          if (b.leaf && k > 2 && k % 3 === 2) setc(b.x + o + (k % 2 ? 1 : -1), y, k % 2 ? ")" : "(", "#7bbf6a");
        }
      });

      // flowers
      flowers.forEach(([x, y], i) => {
        const v = Math.sin(t * 2 + i * 1.7);
        setc(x, y, v > 0 ? "*" : "+", v > 0 ? "#fff5ef" : "#cfc6c0");
      });

      // leaves
      leaves.forEach((l) => { setc(l.x + Math.sin(t * 1.3 + l.p) * 2, l.y, "&", "#6aa75d"); });
    }

    function draw() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = font;
      ctx.textBaseline = "top";
      let cur = "";
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const ch = C[i];
          if (ch === " ") continue;
          const col = K[i];
          if (col !== cur) { ctx.fillStyle = col; cur = col; }
          ctx.fillText(ch, x * CW, y * LH);
        }
      }
    }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // вписываем canvas в слот без искажений пропорций
    const fit = () => {
      const box = slot.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const ratio = cv.width / cv.height;
      let w = box.width;
      let h = w / ratio;
      if (h > box.height) { h = box.height; w = h * ratio; }
      cv.style.width = `${Math.floor(w)}px`;
      cv.style.height = `${Math.floor(h)}px`;
    };
    fit();
    window.addEventListener("resize", fit);

    if (reduce) {
      frame(3.2);
      draw();
      return;
    }

    let visible = true;
    let docVisible = document.visibilityState !== "hidden";
    let rafId = 0;
    let last = 0;       // время последнего отрисованного кадра, сек
    let lastRender = 0; // timestamp последнего отрисованного кадра, мс
    const FRAME_MS = 1000 / 30; // ограничение ~30 fps

    const shouldRun = () => visible && docVisible;

    function tick(ms) {
      rafId = 0;
      // пропускаем кадры, пока с прошлой отрисовки не прошло 1000/30 мс
      if (ms - lastRender >= FRAME_MS) {
        const t = ms / 1000;
        const dt = Math.min(0.05, last ? t - last : 0.016);
        last = t;
        leaves.forEach((l) => {
          l.x += l.vx * dt;
          l.y += l.vy * dt;
          if (l.y > 42 || l.x > W) { l.y = -1; l.x = 10 + rnd() * 80; }
        });
        frame(t);
        draw();
        lastRender = ms;
      }
      if (shouldRun()) rafId = requestAnimationFrame(tick);
    }

    const start = () => {
      if (rafId || !shouldRun()) return;
      last = 0;
      rafId = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    };

    // ставим цикл на паузу, когда вкладка скрыта
    document.addEventListener("visibilitychange", () => {
      docVisible = document.visibilityState !== "hidden";
      if (docVisible) start(); else stop();
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        if (visible) start(); else stop();
      }, { threshold: 0.05 }).observe(cv);
    } else {
      start();
    }
  }

  return { init };
})();
