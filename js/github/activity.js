const DAY = 24 * 60 * 60 * 1000;

function isValidSha(value) {
  return typeof value === "string" && /^[a-f0-9]{40}$/i.test(value);
}

async function getCommitsForPushEvent(event, request) {
  const fullName = event.repo?.name || "";
  const [owner, repo] = fullName.split("/");
  const payload = event.payload || {};
  const head = payload.head;
  if (!owner || !repo || !isValidSha(head)) return [];

  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const before = payload.before;
  const branch = String(payload.ref || "").replace(/^refs\/heads\//, "");
  let commits = [];

  if (isValidSha(before) && !/^0+$/.test(before) && before !== head) {
    try {
      const comparison = await request(`${repoPath}/compare/${before}...${head}?per_page=100`);
      commits = Array.isArray(comparison.commits) ? comparison.commits : [];

      const totalCommits = Number(comparison.total_commits || 0);
      const lastPage = Math.ceil(totalCommits / 100);
      if (lastPage > 1) {
        const recentPage = await request(
          `${repoPath}/compare/${before}...${head}?per_page=100&page=${lastPage}`
        );
        commits = Array.isArray(recentPage.commits) ? recentPage.commits : commits;
      }
    } catch (error) {
      console.warn(`Could not expand push activity for ${fullName}:`, error);
    }
  }

  if (!commits.length) {
    const headCommit = await request(`${repoPath}/commits/${head}`);
    commits = [headCommit];
  }

  return commits.map(commit => ({
    ...commit,
    repository: fullName,
    branch,
    activityDate: event.created_at,
    html_url: commit.html_url || `https://github.com/${fullName}/commit/${commit.sha}`
  })).filter(commit => isValidSha(commit.sha));
}

export async function loadPublicActivity(username, request) {
  const allEvents = [];

  // GitHub exposes at most 300 public events from the past 30 days.
  for (let page = 1; page <= 3; page += 1) {
    let pageEvents;
    try {
      pageEvents = await request(
        `/users/${encodeURIComponent(username)}/events/public?per_page=100&page=${page}`
      );
    } catch (error) {
      if (page === 1) throw error;
      console.warn(`GitHub Activity page ${page} is unavailable; using earlier pages:`, error);
      break;
    }

    if (!Array.isArray(pageEvents)) break;
    allEvents.push(...pageEvents);
    if (pageEvents.length < 100) break;
  }

  return allEvents;
}

export async function loadCommitsFromActivity(events, username, request, maxCommits = 8) {
  const pushEvents = events
    .filter(event => event.type === "PushEvent"
      && String(event.actor?.login || "").toLowerCase() === username.toLowerCase()
      && event.repo?.name
      && isValidSha(event.payload?.head))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  if (!pushEvents.length) return [];

  const limit = Math.min(20, Math.max(1, Number(maxCommits || 8)));
  const unique = new Map();
  let failedPushes = 0;

  for (const event of pushEvents) {
    if (unique.size >= limit) break;

    try {
      const commits = await getCommitsForPushEvent(event, request);
      commits.reverse().forEach(commit => {
        if (commit.sha && !unique.has(commit.sha)) unique.set(commit.sha, commit);
      });
    } catch (error) {
      failedPushes += 1;
      console.warn(`Could not load commits for activity event ${event.id}:`, error);
    }
  }

  const result = [...unique.values()].slice(0, limit);
  if (!result.length && failedPushes) {
    throw new Error("Не удалось получить детали коммитов из push-событий");
  }
  return result;
}

export function getActivityCounts(events) {
  const counts = Array(30).fill(0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  events.forEach(event => {
    const date = new Date(event.created_at);
    date.setHours(0, 0, 0, 0);
    const age = Math.floor((today.getTime() - date.getTime()) / DAY);
    if (age >= 0 && age < 30) counts[29 - age] += 1;
  });

  return counts;
}
