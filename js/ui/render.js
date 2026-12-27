import { $, make, setText, isHttpUrl, formatDate, animateNumber } from "./dom.js";

export function applySheetText(config) {
  document.querySelectorAll("[data-sheet-key]").forEach(element => {
    const value = config.text?.[element.dataset.sheetKey];
    element.dataset.defaultText ??= element.textContent;
    element.textContent = value ?? element.dataset.defaultText;
  });

  if (config.site?.title) document.title = config.site.title;
  const author = config.site?.author || "Станислав Волков";
  const authorLine = $("hero-author");
  if (authorLine) authorLine.textContent = `${author} / Портфолио`;

  const copyright = $("copyright");
  if (copyright) {
    copyright.textContent = `© ${config.site?.year || new Date().getFullYear()} Solath — ${author}`;
  }
}

export function renderProfile(config) {
  if (!Array.isArray(config.profile)) return;
  const target = $("profile-spec");
  if (!target) return;

  target.replaceChildren();
  config.profile.forEach(item => {
    const row = make("div", null, "spec-row");
    row.append(make("dt", item.label), make("dd", item.value));
    target.append(row);
  });
}

export function renderFocus(config) {
  if (!Array.isArray(config.focus)) return;
  const target = $("focus-grid");
  if (!target) return;

  target.replaceChildren();
  config.focus.forEach(item => {
    const card = make("article", null, "focus-item");
    card.append(make("small", item.label), make("h3", item.name), make("p", item.text));
    target.append(card);
  });
}

export function renderProjects(config) {
  const target = $("cards");
  if (!target) return;
  target.replaceChildren();

  const projects = Array.isArray(config.projects) ? config.projects : [];
  projects.forEach((project, index) => {
    const card = make("article", null, "project-card");
    const number = make("div", null, "project-number");
    number.append(make("span", `${String(index + 1).padStart(2, "0")} / Project`));
    number.append(make("span", "Case study"));

    const title = make("h3", project.name, "project-title");
    const summary = make("p", project.text, "project-summary");
    const contribution = make("div", null, "project-contribution");
    contribution.append(
      make("b", "Мой вклад"),
      make("p", project.role)
    );

    const tags = make("div", null, "project-tags");
    (Array.isArray(project.tags) ? project.tags : []).forEach(tag => tags.append(make("span", tag)));

    card.append(number, title);
    if (project.text) card.append(summary);
    if (project.role) card.append(contribution);
    card.append(tags);

    if (isHttpUrl(project.url)) {
      const link = make("a", null, "project-link");
      link.href = project.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.append(make("span", "Открыть проект"), make("span", "↗"));
      card.append(link);
    }

    target.append(card);
  });
}

export function renderContacts(config) {
  const target = $("links");
  if (!target) return;
  target.replaceChildren();

  const contacts = Array.isArray(config.contacts) ? config.contacts : [];
  contacts.forEach(item => {
    const validUrl = typeof item.url === "string"
      && (isHttpUrl(item.url) || item.url.startsWith("mailto:") || item.url.startsWith("https://t.me/"));
    const row = make(validUrl ? "a" : "div", null, "contact-row");

    if (validUrl) {
      row.href = item.url;
      if (!item.url.startsWith("mailto:")) {
        row.target = "_blank";
        row.rel = "noopener noreferrer";
      }
    } else {
      row.classList.add("disabled");
      row.setAttribute("aria-disabled", "true");
    }

    row.append(
      make("span", item.label || "Контакт", "contact-name"),
      make("span", item.value, "contact-value"),
      make("span", validUrl ? "↗" : "—", "contact-arrow")
    );
    target.append(row);
  });
}

export function renderLanguages(repositories) {
  const target = $("langs");
  if (!target) return;

  const counts = {};
  repositories.forEach(repository => {
    if (repository.language) counts[repository.language] = (counts[repository.language] || 0) + 1;
  });

  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (!total) {
    target.replaceChildren(make("p", "Нет данных о языках репозиториев", "mono muted"));
    return;
  }

  const items = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => {
      const percentage = Math.round(count / total * 100);
      const item = make("div", null, "language-item");
      const meta = make("div", null, "language-meta");
      meta.append(make("span", name), make("span", `${percentage}%`));
      const track = make("div", null, "language-track");
      const fill = make("i");
      fill.style.width = `${percentage}%`;
      track.append(fill);
      item.append(meta, track);
      return item;
    });

  target.replaceChildren(...items);
}

export function drawActivity(activityDays) {
  const target = $("bars");
  if (!target) return;

  const max = Math.max(1, ...activityDays);
  target.replaceChildren(...activityDays.map((count, index) => {
    const bar = make("i", null, count ? "" : "empty");
    bar.style.height = `${Math.max(4, count / max * 100)}%`;
    bar.title = `${count} событий · день ${index + 1}`;
    return bar;
  }));
}

export function renderCommits(commits) {
  const target = $("commits");
  if (!target) return;
  target.replaceChildren();

  if (!commits.length) {
    target.append(make(
      "p",
      "В доступной публичной активности за последние 30 дней push-события с коммитами не найдены.",
      "commit-empty"
    ));
    setText("commit-status", "Нет коммитов в Activity");
    return;
  }

  commits.forEach(item => {
    const link = make("a", null, "commit-item");
    link.href = item.html_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    const message = (item.commit?.message || "Коммит без описания").split("\n")[0].trim();
    link.append(make("span", message || "Коммит без описания", "commit-title"));

    const meta = make("span", null, "commit-meta");
    const location = item.branch ? `${item.repository} · ${item.branch}` : item.repository;
    meta.append(
      make("span", location, "commit-repo"),
      make("time", formatDate(item.activityDate || item.commit?.author?.date || item.commit?.committer?.date))
    );
    link.append(meta);
    target.append(link);
  });

  setText("commit-status", `${commits.length} коммитов из Activity`);
}

export function renderGithubStats(profile, ownRepositories, activityCounts) {
  const totalStars = ownRepositories.reduce(
    (sum, repository) => sum + (repository.stargazers_count || 0),
    0
  );

  animateNumber($("repos"), profile.public_repos ?? 0);
  animateNumber($("followers"), profile.followers ?? 0);
  animateNumber($("stars"), totalStars);
  animateNumber($("events"), activityCounts.reduce((sum, count) => sum + count, 0));
  drawActivity(activityCounts);
  renderLanguages(ownRepositories);
}

export function renderGithubError(message) {
  const target = $("commits");
  if (target) target.replaceChildren(make("p", message, "commit-empty"));
}
