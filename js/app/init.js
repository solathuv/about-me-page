import { loadGoogleSheetConfig } from "../config/google-sheets.js";
import { createGithubApi } from "../github/api.js";
import {
  getActivityCounts,
  loadCommitsFromActivity,
  loadPublicActivity
} from "../github/activity.js";
import { setText } from "../ui/dom.js";
import {
  applySheetText,
  renderCommits,
  renderContacts,
  renderFocus,
  renderGithubError,
  renderGithubStats,
  renderProfile,
  renderProjects
} from "../ui/render.js";
import {
  setupActiveNavigation,
  setupReveals,
  setupScrollProgress
} from "../ui/effects.js";

async function loadGithub(config, request) {
  const username = String(config.github?.username || "").trim();
  if (!username) {
    setText("status", "Укажите GitHub username в Google Sheets");
    setText("commit-status", "GitHub username не указан");
    return;
  }

  setText("status", "Загрузка публичных данных…");
  setText("commit-status", "Загрузка Activity…");

  try {
    const [profile, repositories, events] = await Promise.all([
      request(`/users/${encodeURIComponent(username)}`),
      request(`/users/${encodeURIComponent(username)}/repos?per_page=100&sort=pushed&type=owner`),
      loadPublicActivity(username, request)
    ]);

    const ownRepositories = repositories.filter(repository => !repository.fork);
    renderGithubStats(profile, ownRepositories, getActivityCounts(events));
    setText("status", `Публичный профиль · @${username}`);

    try {
      const commits = await loadCommitsFromActivity(
        events,
        username,
        request,
        config.github?.maxCommits
      );
      renderCommits(commits);
    } catch (error) {
      setText("commit-status", "Не удалось получить коммиты из Activity");
      renderGithubError("GitHub временно не отдал детали коммитов. Попробуйте обновить страницу позже.");
      console.warn("GitHub activity commit loading failed:", error);
    }
  } catch (error) {
    const suffix = error?.status === 403 || error?.status === 429
      ? " Достигнут лимит GitHub API; данные обновятся после сброса лимита."
      : " Проверьте username и доступность API.";
    setText("status", `Не удалось загрузить GitHub.${suffix}`);
    setText("commit-status", "Не удалось получить Activity");
    renderGithubError("Публичная активность временно недоступна. Обновите страницу позднее.");
    console.warn("GitHub data loading failed:", error);
  }
}

function renderContent(config) {
  applySheetText(config);
  renderProfile(config);
  renderFocus(config);
  renderProjects(config);
  renderContacts(config);
  document.getElementById("page-loader").classList.add("is-ready");
}

export async function init() {
  setupScrollProgress();
  setupReveals();
  setupActiveNavigation();

  const localConfig = window.SOLATH_CONFIG || {};
  let displayed;
  const config = await loadGoogleSheetConfig(localConfig, cached => {
    renderContent(cached);
    displayed = cached;
  });
  if (config !== displayed) renderContent(config);

  const githubApi = createGithubApi(() => config);
  await loadGithub(config, githubApi.request);
}
