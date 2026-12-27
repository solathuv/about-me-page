export function createGithubApi(getConfig) {
  function cacheRead(key) {
    try {
      const entry = JSON.parse(localStorage.getItem(key) || "null");
      const cacheMinutes = Number(getConfig()?.github?.cacheMinutes || 10);
      if (!entry || Date.now() - entry.savedAt > cacheMinutes * 60_000) return null;
      return entry.value;
    } catch {
      return null;
    }
  }

  function cacheWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), value }));
    } catch {
      // Storage can be unavailable in private mode. Network data still renders normally.
    }
  }

  async function request(path) {
    const url = `https://api.github.com${path}`;
    const key = `solath:github:${url}`;
    const cached = cacheRead(key);
    if (cached) return cached;

    const response = await fetch(url, {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
      }
    });

    if (!response.ok) {
      const error = new Error(`GitHub API вернул ${response.status}`);
      error.status = response.status;
      throw error;
    }

    const data = await response.json();
    cacheWrite(key, data);
    return data;
  }

  return { request };
}
