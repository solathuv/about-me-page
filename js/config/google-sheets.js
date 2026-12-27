import { setText } from "../ui/dom.js";

function csvUrlFromSheetLink(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  if (
    /\/pub\?.*(output|format)=csv/i.test(raw)
    || /tqx=out%3Acsv|tqx=out:csv/i.test(raw)
    || /format=csv/i.test(raw)
  ) {
    return raw;
  }

  const match = raw.match(/docs\.google\.com\/spreadsheets\/d\/([^/]+)/i);
  if (!match) throw new Error("Вставьте обычную ссылку Google Sheets");

  const gidMatch = raw.match(/[?#&]gid=(\d+)/i);
  const gid = gidMatch ? `&gid=${gidMatch[1]}` : "";
  return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv${gid}`;
}

function parseSheetRows(csv) {
  if (!window.Papa || typeof window.Papa.parse !== "function") {
    throw new Error("Papa Parse не загрузился. Проверьте подключение библиотеки");
  }

  const result = window.Papa.parse(csv, {
    header: true,
    skipEmptyLines: true,
    transformHeader: header => String(header).replace(/^\uFEFF/, "").trim().toLowerCase(),
    transform: value => String(value ?? "").trim()
  });

  const quoteError = (result.errors || []).find(error => error.type === "Quotes");
  if (quoteError) throw new Error(`CSV содержит ошибку кавычек: ${quoteError.message}`);

  const headers = Array.isArray(result.meta?.fields) ? result.meta.fields : [];
  const required = ["type", "key", "value", "extra", "tags", "url"];
  if (!required.every(header => headers.includes(header))) {
    throw new Error("Не совпадают столбцы таблицы. Используйте шаблон из архива");
  }

  const records = (Array.isArray(result.data) ? result.data : [])
    .filter(record => record && Object.values(record).some(value => String(value ?? "").trim() !== ""))
    .map(record => Object.fromEntries(
      Object.entries(record).map(([key, value]) => [key, String(value ?? "").trim()])
    ))
    .filter(record => record.key && /^(site|text|github|profile|focus|project|contact)$/i.test(record.type));

  if (!records.length) throw new Error("Таблица пуста или не содержит строк с данными");
  if (result.errors?.length) console.warn("Papa Parse: обнаружены некритичные ошибки CSV", result.errors);

  return records;
}

function configFromSheet(records) {
  const result = {
    site: {},
    github: {},
    text: {},
    profile: [],
    focus: [],
    projects: [],
    contacts: []
  };

  for (const record of records) {
    const type = record.type.toLowerCase();
    const key = record.key;

    if (type === "site") {
      result.site[key] = record.value;
    } else if (type === "text") {
      result.text[key] = record.value;
    } else if (type === "github") {
      if (["maxCommits", "cacheMinutes"].includes(key)) {
        const parsed = Number(record.value);
        if (Number.isFinite(parsed) && parsed > 0) result.github[key] = parsed;
      } else if (key === "username") {
        result.github.username = record.value;
      }
    } else if (type === "profile") {
      if (record.value) result.profile.push({ label: key, value: record.value });
    } else if (type === "focus") {
      result.focus.push({ label: key, name: record.value, text: record.extra });
    } else if (type === "project") {
      result.projects.push({
        name: key,
        text: record.value,
        role: record.extra,
        tags: record.tags ? record.tags.split(";").map(value => value.trim()).filter(Boolean) : [],
        url: record.url
      });
    } else if (type === "contact") {
      result.contacts.push({ label: key, value: record.value, url: record.url });
    }
  }

  return result;
}

function mergeConfig(base, override) {
  return {
    ...base,
    site: { ...(base.site || {}), ...(override.site || {}) },
    github: { ...(base.github || {}), ...(override.github || {}) },
    text: { ...(base.text || {}), ...(override.text || {}) },
    profile: override.profile ?? (base.profile || []),
    focus: override.focus ?? (base.focus || []),
    projects: override.projects ?? (base.projects || []),
    contacts: override.contacts ?? (base.contacts || [])
  };
}

export async function loadGoogleSheetConfig(baseConfig, showCached) {
  const settings = baseConfig.googleSheet || {};
  if (!settings.enabled || !String(settings.url || "").trim()) return baseConfig;

  let url;
  try {
    url = csvUrlFromSheetLink(settings.url);
  } catch (error) {
    console.warn("Google Sheets URL is invalid; using local config:", error);
    return baseConfig;
  }
  if (!url) return baseConfig;

  const cacheKey = `solath:sheet:${url}`;
  const cacheMinutes = Number(settings.cacheMinutes ?? 5);
  let cachedConfig;
  let cached;

  try {
    cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
    if (cached?.csv) {
      cachedConfig = mergeConfig(baseConfig, configFromSheet(parseSheetRows(cached.csv)));
    }
  } catch {
    // A broken or inaccessible cache must not prevent a fresh request.
  }

  if (cachedConfig) {
    if (Date.now() - cached.savedAt < cacheMinutes * 60_000) return cachedConfig;
    showCached?.(cachedConfig);
  }

  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Google Sheets вернул HTTP ${response.status}`);

    const csv = await response.text();
    if (/^\s*<!doctype html|^\s*<html/i.test(csv)) {
      throw new Error("Таблица закрыта. Включите доступ «Читатель для всех по ссылке»");
    }

    const config = cachedConfig && csv === cached.csv
      ? cachedConfig
      : mergeConfig(baseConfig, configFromSheet(parseSheetRows(csv)));
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), csv }));
    } catch {
      // Cache is optional. The fetched configuration is still usable.
    }
    
    return config;
  } catch (error) {
    console.warn("Google Sheets config unavailable:", error);
    if (cachedConfig) return cachedConfig;
    return baseConfig;
  }
}
