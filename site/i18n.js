// Core 13-language internationalization runtime for TerraForge Website & Online HowTo
import { I18N_EU } from "./i18n-eu.js";
import { I18N_GLOBAL } from "./i18n-global.js";

export const DICTIONARIES = {
  ...I18N_EU,
  ...I18N_GLOBAL
};

export const SUPPORTED_LANGS = [
  "de", "en", "es", "fr", "pt", "it", "pl",
  "tr", "ru", "uk", "ja", "zh", "ko"
];

const SUPPORTED_SET = new Set(SUPPORTED_LANGS);
const LANG_ALIASES = {
  ua: "uk",
  jp: "ja",
  cn: "zh",
  kr: "ko"
};

export const LANG_STORAGE_KEY = "tf-lang";

let currentLang = "de";

export function normalizeLangCode(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (SUPPORTED_SET.has(cleaned)) return cleaned;
  const primary = cleaned.split(/[-_]/)[0];
  if (SUPPORTED_SET.has(primary)) return primary;
  if (Object.hasOwn(LANG_ALIASES, primary)) return LANG_ALIASES[primary];
  return null;
}

export function detectInitialLanguage() {
  // 1. Explicit ?lang= query parameter
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = normalizeLangCode(params.get("lang"));
    if (fromUrl) {
      try { localStorage.setItem(LANG_STORAGE_KEY, fromUrl); } catch {}
      return fromUrl;
    }
  } catch {}

  // 2. Previously chosen language in localStorage
  try {
    const saved = normalizeLangCode(localStorage.getItem(LANG_STORAGE_KEY));
    if (saved) return saved;
  } catch {}

  // 3. Browser language preferences (navigator.languages)
  const navList = Array.isArray(navigator.languages) && navigator.languages.length > 0
    ? navigator.languages
    : (navigator.language ? [navigator.language] : []);

  for (const entry of navList) {
    const matched = normalizeLangCode(entry);
    if (matched) return matched;
  }

  // 4. Fallback: English for unmatched international locales, German if none exposed
  return navList.length > 0 ? "en" : "de";
}

export function getLang() {
  return currentLang;
}

export function t(key, vars = undefined, lang = currentLang) {
  const pack = DICTIONARIES[lang] || DICTIONARIES.de;
  let template = pack?.[key] ?? DICTIONARIES.en?.[key] ?? DICTIONARIES.de?.[key] ?? key;
  if (vars && typeof template === "string") {
    for (const [k, v] of Object.entries(vars)) {
      template = template.replaceAll(`{${k}}`, String(v));
    }
  }
  return template;
}

export function applyTranslations(lang) {
  const next = normalizeLangCode(lang) || "de";
  currentLang = next;

  // Update <html lang="...">, document.title, and <meta name="description">
  document.documentElement.lang = next;
  const isHowto =
    document.documentElement.dataset.page === "howto" ||
    Boolean(document.querySelector(".docs-page"));

  document.title = t(isHowto ? "meta.howto.title" : "meta.home.title");
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) {
    metaDesc.setAttribute("content", t(isHowto ? "meta.howto.desc" : "meta.home.desc"));
  }

  // Plain text nodes
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  });

  // Static dictionary markup nodes (preserves trusted <code>, <strong>, <em> tags)
  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    const key = el.getAttribute("data-i18n-html");
    if (key) el.innerHTML = t(key);
  });

  // Input placeholders
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.setAttribute("placeholder", t(key));
  });

  // Image alt attributes
  document.querySelectorAll("[data-i18n-alt]").forEach((el) => {
    const key = el.getAttribute("data-i18n-alt");
    if (key) el.setAttribute("alt", t(key));
  });

  // Accessible aria-label attributes
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria");
    if (key) el.setAttribute("aria-label", t(key));
  });

  // Accessible aria-roledescription attributes
  document.querySelectorAll("[data-i18n-roledesc]").forEach((el) => {
    const key = el.getAttribute("data-i18n-roledesc");
    if (key) el.setAttribute("aria-roledescription", t(key));
  });

  // Mobile responsive stacked table column labels on howto.html
  document.querySelectorAll(".docs-table").forEach((tbl) => {
    if (tbl instanceof HTMLElement) {
      const scopeLabel = t("ht.c2.thScope").replaceAll('"', '\\"');
      const actionLabel = t("ht.c2.thAction").replaceAll('"', '\\"');
      tbl.style.setProperty("--label-2", `"${scopeLabel}"`);
      tbl.style.setProperty("--label-3", `"${actionLabel}"`);
    }
  });

  // Sync language selector value
  const langSelect = document.getElementById("site-lang-select");
  if (langSelect instanceof HTMLSelectElement && langSelect.value !== next) {
    langSelect.value = next;
  }

  // Notify app.js to refresh dynamic release labels, pause/play, SHA status, and HowTo filter counts
  window.dispatchEvent(new CustomEvent("tf:langchange", { detail: { lang: next } }));
}

export function setLanguage(lang, { persist = true } = {}) {
  const next = normalizeLangCode(lang) || "de";
  if (persist) {
    try { localStorage.setItem(LANG_STORAGE_KEY, next); } catch {}
  }

  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("lang")) {
      url.searchParams.set("lang", next);
      window.history.replaceState(null, "", url);
    }
  } catch {}

  applyTranslations(next);
}

export function initI18n() {
  const langSelect = document.getElementById("site-lang-select");
  if (langSelect instanceof HTMLSelectElement) {
    langSelect.addEventListener("change", () => {
      setLanguage(langSelect.value, { persist: true });
    });
  }

  const initial = detectInitialLanguage();
  applyTranslations(initial);
  return initial;
}
