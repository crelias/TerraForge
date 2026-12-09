import { initI18n, t } from "./i18n.js";

// Progressive enhancement: load Popover polyfill only when native support is missing
if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
  import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
}

const reducedMotionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
const darkMq = window.matchMedia("(prefers-color-scheme: dark)");

// ============================================================================
// 1. ANIMATED TOPOGRAPHIC CONTOUR BACKDROP (Marching-Squares Isolines)
// ============================================================================
const topoCanvas = document.getElementById("topo-backdrop");
if (topoCanvas instanceof HTMLCanvasElement) {
  const ctx = topoCanvas.getContext("2d");
  let cw = 0;
  let ch = 0;
  let dpr = 1;
  let animTime = 0;
  let rafId = 0;
  let pointerNormX = 0;
  let pointerNormY = 0;

  function sampleElevation(x, y, tSec) {
    // Smooth multi-octave analytical terrain field for crisp topographic contour rings
    const nx = x * 0.0021 + pointerNormX * 0.14;
    const ny = y * 0.0021 + pointerNormY * 0.14;
    const w1 = Math.sin(nx * 2.1 + tSec * 0.32) * Math.cos(ny * 1.8 - tSec * 0.24);
    const w2 = Math.sin((nx * 0.9 - ny * 1.3) * 2.6 - tSec * 0.19) * 0.55;
    const w3 = Math.cos((nx * 1.7 + ny * 1.5) * 3.4 + tSec * 0.27) * 0.28;
    const ridge = 1.0 - Math.abs(Math.sin(nx * 1.35 + ny * 0.95 + tSec * 0.15));
    return (w1 + w2 + w3 + ridge * 0.65) * 0.42;
  }

  function resizeTopo() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth;
    ch = window.innerHeight;
    topoCanvas.width = Math.max(1, Math.floor(cw * dpr));
    topoCanvas.height = Math.max(1, Math.floor(ch * dpr));
    drawTopoFrame();
  }

  function isLightThemeActive() {
    const exp = document.documentElement.dataset.theme;
    if (exp === "light") return true;
    if (exp === "dark") return false;
    return !darkMq.matches;
  }

  function drawTopoFrame() {
    if (!ctx || cw <= 0 || ch <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    const step = cw < 700 ? 26 : 22;
    const cols = Math.ceil(cw / step) + 1;
    const rows = Math.ceil(ch / step) + 1;
    const grid = new Float32Array(cols * rows);
    const scrollShift = window.scrollY * 0.22;

    for (let r = 0; r < rows; r++) {
      const py = r * step + scrollShift;
      for (let c = 0; c < cols; c++) {
        grid[r * cols + c] = sampleElevation(c * step, py, animTime);
      }
    }

    const light = isLightThemeActive();
    const levels = [-0.45, -0.27, -0.09, 0.09, 0.27, 0.45, 0.63, 0.81];

    for (let li = 0; li < levels.length; li++) {
      const iso = levels[li];
      const isIndexContour = li % 3 === 1;
      ctx.beginPath();
      ctx.lineWidth = isIndexContour ? 1.25 : 0.75;
      ctx.strokeStyle = light
        ? (isIndexContour ? "rgba(15, 23, 42, 0.11)" : "rgba(15, 23, 42, 0.055)")
        : (isIndexContour ? "rgba(226, 232, 240, 0.11)" : "rgba(226, 232, 240, 0.048)");

      for (let r = 0; r < rows - 1; r++) {
        const y0 = r * step;
        const y1 = y0 + step;
        const rowOff = r * cols;
        const nextOff = rowOff + cols;

        for (let c = 0; c < cols - 1; c++) {
          const v0 = grid[rowOff + c];
          const v1 = grid[rowOff + c + 1];
          const v2 = grid[nextOff + c + 1];
          const v3 = grid[nextOff + c];

          const mask =
            (v0 >= iso ? 1 : 0) |
            (v1 >= iso ? 2 : 0) |
            (v2 >= iso ? 4 : 0) |
            (v3 >= iso ? 8 : 0);
          if (mask === 0 || mask === 15) continue;

          const x0 = c * step;
          const x1 = x0 + step;

          const interp = (a, b) => {
            const d = b - a;
            return Math.abs(d) < 1e-5 ? 0.5 : (iso - a) / d;
          };

          const topX = x0 + step * interp(v0, v1);
          const rightY = y0 + step * interp(v1, v2);
          const botX = x0 + step * interp(v3, v2);
          const leftY = y0 + step * interp(v0, v3);

          const seg = (ax, ay, bx, by) => {
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
          };

          switch (mask) {
            case 1: case 14: seg(x0, leftY, topX, y0); break;
            case 2: case 13: seg(topX, y0, x1, rightY); break;
            case 3: case 12: seg(x0, leftY, x1, rightY); break;
            case 4: case 11: seg(x1, rightY, botX, y1); break;
            case 5:
              seg(x0, leftY, topX, y0);
              seg(x1, rightY, botX, y1);
              break;
            case 6: case 9: seg(topX, y0, botX, y1); break;
            case 7: case 8: seg(x0, leftY, botX, y1); break;
            case 10:
              seg(topX, y0, x1, rightY);
              seg(x0, leftY, botX, y1);
              break;
          }
        }
      }
      ctx.stroke();
    }
  }

  let lastTs = performance.now();
  function tickTopo(now) {
    const dt = Math.min(0.08, (now - lastTs) * 0.001);
    lastTs = now;
    animTime += dt * 0.55;
    drawTopoFrame();
    if (!reducedMotionMq.matches && !document.hidden) {
      rafId = requestAnimationFrame(tickTopo);
    } else {
      rafId = 0;
    }
  }

  function startOrStopTopoLoop() {
    if (reducedMotionMq.matches || document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      drawTopoFrame();
    } else if (!rafId) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tickTopo);
    }
  }

  window.addEventListener("resize", resizeTopo, { passive: true });
  window.addEventListener("scroll", () => {
    if (reducedMotionMq.matches) drawTopoFrame();
  }, { passive: true });
  window.addEventListener("pointermove", (e) => {
    if (reducedMotionMq.matches || cw <= 0 || ch <= 0) return;
    pointerNormX = (e.clientX / cw - 0.5);
    pointerNormY = (e.clientY / ch - 0.5);
  }, { passive: true });

  document.addEventListener("visibilitychange", startOrStopTopoLoop);
  reducedMotionMq.addEventListener("change", startOrStopTopoLoop);

  resizeTopo();
  startOrStopTopoLoop();
  window.__redrawTopo = drawTopoFrame;
}

// ============================================================================
// 2. HERO AUTO-ROTATING WIDESCREEN SHOWCASE (WCAG 2.2.2 Pause/Play compliant)
// ============================================================================
const heroRotator = document.getElementById("hero-rotator");
const slides = Array.from(document.querySelectorAll(".rotator-slide"));
const pills = Array.from(document.querySelectorAll(".rotator-pill"));
const pauseBtn = document.getElementById("rotator-pause");
let refreshRotatorLabels = () => {};

if (heroRotator && slides.length > 1) {
  const SLIDE_INTERVAL_MS = 5200;
  let activeIndex = 0;
  let userPaused = reducedMotionMq.matches;
  let hoverPaused = false;
  let timerId = 0;

  function syncPauseVisualState() {
    const effectivelyPaused = userPaused || hoverPaused || reducedMotionMq.matches;
    if (effectivelyPaused) {
      heroRotator.setAttribute("data-paused", "true");
    } else {
      heroRotator.removeAttribute("data-paused");
    }
    if (pauseBtn) {
      pauseBtn.textContent = userPaused ? t("ui.play") : t("ui.pause");
    }
  }

  refreshRotatorLabels = syncPauseVisualState;

  function restartSlideTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = 0;
    }
    syncPauseVisualState();
    if (!userPaused && !hoverPaused && !reducedMotionMq.matches) {
      timerId = window.setInterval(() => {
        showSlide((activeIndex + 1) % slides.length, false);
      }, SLIDE_INTERVAL_MS);
    }
  }

  function showSlide(nextIdx, resetProgress = true) {
    activeIndex = (nextIdx + slides.length) % slides.length;
    slides.forEach((sl, idx) => {
      if (idx === activeIndex) sl.setAttribute("data-active", "true");
      else sl.removeAttribute("data-active");
    });

    pills.forEach((pill, idx) => {
      const isCurrent = idx === activeIndex;
      if (isCurrent) {
        pill.setAttribute("aria-current", "true");
        if (resetProgress) {
          const bar = pill.querySelector(".rotator-pill-progress");
          if (bar instanceof HTMLElement) {
            bar.style.animation = "none";
            void bar.offsetWidth;
            bar.style.animation = "";
          }
        }
      } else {
        pill.removeAttribute("aria-current");
      }
    });
  }

  pills.forEach((pill, idx) => {
    pill.addEventListener("click", () => {
      showSlide(idx, true);
      restartSlideTimer();
    });
  });

  pauseBtn?.addEventListener("click", () => {
    userPaused = !userPaused;
    showSlide(activeIndex, true);
    restartSlideTimer();
  });

  heroRotator.addEventListener("pointerenter", () => {
    hoverPaused = true;
    restartSlideTimer();
  });

  heroRotator.addEventListener("pointerleave", () => {
    hoverPaused = false;
    showSlide(activeIndex, true);
    restartSlideTimer();
  });

  reducedMotionMq.addEventListener("change", () => {
    if (reducedMotionMq.matches) userPaused = true;
    restartSlideTimer();
  });

  restartSlideTimer();
}

// ============================================================================
// 3. CARD POINTER SPOTLIGHT & SCROLL-REVEAL FALLBACK
// ============================================================================
document.querySelectorAll(".glow-card").forEach((card) => {
  card.addEventListener("pointermove", (ev) => {
    if (!(card instanceof HTMLElement) || !(ev instanceof PointerEvent)) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--spot-x", `${(ev.clientX - rect.left).toFixed(1)}px`);
    card.style.setProperty("--spot-y", `${(ev.clientY - rect.top).toFixed(1)}px`);
  }, { passive: true });
});

if (!CSS.supports("(animation-timeline: view()) and (animation-range: entry)") &&
    !reducedMotionMq.matches) {
  const revealEls = document.querySelectorAll(".reveal-on-scroll");
  revealEls.forEach((el) => el.classList.add("io-pending"));

  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.remove("io-pending");
        entry.target.classList.add("io-visible");
        io.unobserve(entry.target);
      }
    }
  }, { threshold: 0.1 });

  revealEls.forEach((el) => io.observe(el));
}

// ============================================================================
// 4. RESPONSIVE NAVBAR (ResizeObserver inline measurement)
// ============================================================================
const siteHeader = document.getElementById("site-header");
const headerInner = document.getElementById("header-inner");
const siteMenu = document.getElementById("site-menu");
let lastCollapsedHeaderWidth = 0;

function syncNavbarLayout(forceMeasure = false) {
  if (!siteHeader || !headerInner || !siteMenu) return;
  const currentlyWide = siteHeader.classList.contains("is-wide");
  const headerWidth = headerInner.clientWidth;
  if (!currentlyWide && !forceMeasure && headerWidth <= lastCollapsedHeaderWidth) return;

  const wasOpen = !currentlyWide && siteMenu.hasAttribute("popover") && siteMenu.matches(":popover-open");
  siteHeader.classList.add("is-measuring", "is-wide");
  siteMenu.removeAttribute("popover");

  if (headerInner.scrollWidth <= headerInner.clientWidth) {
    siteHeader.classList.add("is-wide");
    lastCollapsedHeaderWidth = 0;
  } else {
    siteHeader.classList.remove("is-wide");
    siteMenu.setAttribute("popover", "auto");
    lastCollapsedHeaderWidth = headerWidth;
    if (wasOpen && typeof siteMenu.showPopover === "function") {
      try { siteMenu.showPopover(); } catch {}
    }
  }

  requestAnimationFrame(() => siteHeader.classList.remove("is-measuring"));
}

if (siteHeader && headerInner && siteMenu) {
  syncNavbarLayout(true);
  const ro = new ResizeObserver(() => syncNavbarLayout(false));
  ro.observe(siteHeader);
  ro.observe(siteMenu);
}

siteMenu?.addEventListener("click", (ev) => {
  const link = ev.target instanceof Element ? ev.target.closest("a") : null;
  if (link && siteMenu.hasAttribute("popover") && siteMenu.matches(":popover-open")) {
    try { siteMenu.hidePopover(); } catch {}
  }
});

// ============================================================================
// 5. THEME TOGGLE (ICON BUTTON) & LIVE RELEASE METADATA HYDRATION
// ============================================================================
const themeBtn = document.getElementById("theme-toggle");

function getEffectiveScheme() {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "dark" || explicit === "light") return explicit;
  return darkMq.matches ? "dark" : "light";
}

function updateThemeUi() {
  const isDark = getEffectiveScheme() === "dark";
  const nextLabel = isDark ? t("ui.themeToLight") : t("ui.themeToDark");
  themeBtn?.setAttribute("aria-label", nextLabel);
  themeBtn?.setAttribute("title", nextLabel);
  if (typeof window.__redrawTopo === "function") window.__redrawTopo();
}

themeBtn?.addEventListener("click", () => {
  const next = getEffectiveScheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("terraforge-site-theme", next); } catch {}
  updateThemeUi();
});

try {
  const saved = localStorage.getItem("terraforge-site-theme");
  if (saved === "dark" || saved === "light") {
    document.documentElement.dataset.theme = saved;
  }
} catch {}

darkMq.addEventListener("change", updateThemeUi);

document.addEventListener("click", async (ev) => {
  const btn = ev.target instanceof Element ? ev.target.closest("[data-copy-target]") : null;
  if (!btn) return;
  const targetId = btn.getAttribute("data-copy-target");
  const text = (targetId ? document.getElementById(targetId) : null)?.textContent?.trim();
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = t("ui.copied");
    setTimeout(() => { btn.textContent = t("ui.copy"); }, 1500);
  } catch {}
});

function resolveRepositorySlug() {
  const rawAttr = document.documentElement.dataset.repo || "";
  if (rawAttr && !rawAttr.includes("__GITHUB_REPOSITORY__") && rawAttr.includes("/")) {
    return rawAttr.trim();
  }
  const host = window.location.hostname;
  if (host.endsWith(".github.io")) {
    const owner = host.slice(0, -".github.io".length);
    const seg = window.location.pathname.split("/").filter(Boolean)[0];
    if (owner && seg) return `${owner}/${seg}`;
  }
  return "crelias/TerraForge";
}

function formatBytes(bytes) {
  return bytes && bytes > 0 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : "";
}

const repoSlug = resolveRepositorySlug();
const repoUrl = `https://github.com/${repoSlug}`;
const manifestAbsUrl = new URL("./update-manifest.json", window.location.href).href;

const manifestUrlEl = document.getElementById("manifest-url-text");
const repoSlugEl = document.getElementById("repo-slug-text");
if (manifestUrlEl) manifestUrlEl.textContent = manifestAbsUrl;
if (repoSlugEl) repoSlugEl.textContent = repoSlug;

for (const id of ["nav-github-link", "footer-repo-link", "hero-github-btn"]) {
  document.getElementById(id)?.setAttribute("href", repoUrl);
}
const allRelEl = document.getElementById("btn-all-releases");
allRelEl?.setAttribute("href", `${repoUrl}/releases`);

const isLinuxVisitor = /Linux|X11/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent);
const heroPrimaryDl = document.getElementById("hero-primary-dl");
const heroPrimaryLabel = document.getElementById("hero-primary-dl-label");

let currentReleaseTag = "v1.1.0";
let winDirectUrl = "";
let linDirectUrl = "";
let winSizeFormatted = "";
let linSizeFormatted = "";

if (isLinuxVisitor) {
  document.getElementById("card-win")?.removeAttribute("data-recommended");
  document.getElementById("card-linux")?.setAttribute("data-recommended", "true");
}

function refreshShaElement(el) {
  if (!el) return;
  const state = el.getAttribute("data-sha-state");
  if (state === "loading") el.textContent = t("ui.shaLoading");
  else if (state === "pending") el.textContent = t("ui.shaPending");
  else if (state === "building") el.textContent = t("ui.shaBuilding");
}

function refreshReleaseLocalizedText() {
  const heroBadge = document.getElementById("hero-version-badge");
  if (heroBadge) {
    heroBadge.textContent = t("hero.badgeTpl", { tag: currentReleaseTag });
  }

  if (heroPrimaryLabel) {
    if (isLinuxVisitor) {
      heroPrimaryLabel.textContent = linDirectUrl
        ? t("hero.dlLinVerTpl", { tag: currentReleaseTag })
        : t("hero.dlLin");
    } else {
      heroPrimaryLabel.textContent = winDirectUrl
        ? t("hero.dlWinVerTpl", { tag: currentReleaseTag })
        : t("hero.dlWin");
    }
  }

  const winSizeEl = document.getElementById("win-size-badge");
  if (winSizeEl) {
    winSizeEl.textContent = winSizeFormatted
      ? `Windows 10 / 11 • ${winSizeFormatted}`
      : t("dl.winBadgeDefault");
  }

  const linSizeEl = document.getElementById("lin-size-badge");
  if (linSizeEl) {
    linSizeEl.textContent = linSizeFormatted
      ? `Linux x64 • ${linSizeFormatted}`
      : t("dl.linBadgeDefault");
  }

  refreshShaElement(document.getElementById("win-sha-text"));
  refreshShaElement(document.getElementById("lin-sha-text"));
}

function applyReleaseData(data) {
  if (!data || !data.version) return;
  const tag = String(data.version).startsWith("v") ? String(data.version) : `v${data.version}`;
  currentReleaseTag = tag;

  const winVer = document.getElementById("win-ver-badge");
  const linVer = document.getElementById("lin-ver-badge");
  if (winVer) winVer.textContent = tag;
  if (linVer) linVer.textContent = tag;

  if (data.htmlUrl && allRelEl) allRelEl.setAttribute("href", data.htmlUrl);

  if (data.windows) {
    const winZipBtn = document.getElementById("btn-dl-win-zip");
    const winExeBtn = document.getElementById("btn-dl-win-exe");
    const winShaEl = document.getElementById("win-sha-text");

    if (data.windows.url && winZipBtn) {
      winDirectUrl = data.windows.url;
      winZipBtn.setAttribute("href", data.windows.url);
      winExeBtn?.setAttribute("href", data.windows.url.replace(/TerraForge-win-x64\.zip$/i, "TerraForge.exe"));
      if (!isLinuxVisitor && heroPrimaryDl) {
        heroPrimaryDl.setAttribute("href", data.windows.url);
      }
    }
    if (winShaEl) {
      if (data.windows.sha256) {
        winShaEl.setAttribute("data-sha-state", "ready");
        winShaEl.textContent = data.windows.sha256;
      } else {
        winShaEl.setAttribute("data-sha-state", "pending");
      }
    }
    winSizeFormatted = formatBytes(data.windows.size);
  }

  if (data.linux) {
    const linTarBtn = document.getElementById("btn-dl-lin-tar");
    const linShaEl = document.getElementById("lin-sha-text");

    if (data.linux.url && linTarBtn) {
      linDirectUrl = data.linux.url;
      linTarBtn.setAttribute("href", data.linux.url);
      if (isLinuxVisitor && heroPrimaryDl) {
        heroPrimaryDl.setAttribute("href", data.linux.url);
      }
    }
    if (linShaEl) {
      if (data.linux.sha256) {
        linShaEl.setAttribute("data-sha-state", "ready");
        linShaEl.textContent = data.linux.sha256;
      } else {
        linShaEl.setAttribute("data-sha-state", "pending");
      }
    }
    linSizeFormatted = formatBytes(data.linux.size);
  }

  refreshReleaseLocalizedText();
}

async function hydrateReleaseFeed() {
  try {
    const resp = await fetch("./update-manifest.json", { cache: "no-cache" });
    if (resp.ok) {
      const manifest = await resp.json();
      if (manifest?.windows?.sha256 || manifest?.windows?.size > 0) {
        applyReleaseData(manifest);
        return;
      }
    }
  } catch {}

  try {
    const ghResp = await fetch(`https://api.github.com/repos/${repoSlug}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" }
    });
    if (!ghResp.ok) {
      if (ghResp.status === 404) {
        const actionsUrl = `${repoUrl}/actions`;
        for (const id of ["btn-dl-win-zip", "btn-dl-win-exe", "btn-dl-lin-tar"]) {
          document.getElementById(id)?.setAttribute("href", actionsUrl);
        }
        const winShaEl = document.getElementById("win-sha-text");
        const linShaEl = document.getElementById("lin-sha-text");
        winShaEl?.setAttribute("data-sha-state", "building");
        linShaEl?.setAttribute("data-sha-state", "building");
        refreshReleaseLocalizedText();
      }
      return;
    }
    const rel = await ghResp.json();
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const winAsset = assets.find((a) => /win-x64.*\.zip$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name));
    const linAsset = assets.find((a) => /linux-x64.*\.tar\.gz$/i.test(a.name));
    const parseDigest = (d) => (typeof d === "string" && d.startsWith("sha256:") ? d.slice(7) : "");

    applyReleaseData({
      version: rel.tag_name || "1.1.0",
      htmlUrl: rel.html_url,
      windows: winAsset ? {
        name: winAsset.name,
        url: winAsset.browser_download_url,
        size: winAsset.size,
        sha256: parseDigest(winAsset.digest)
      } : undefined,
      linux: linAsset ? {
        name: linAsset.name,
        url: linAsset.browser_download_url,
        size: linAsset.size,
        sha256: parseDigest(linAsset.digest)
      } : undefined
    });
  } catch {}
}

// ============================================================================
// 6. HOWTO DOCUMENTATION LIVE SEARCH & CHAPTER HIGHLIGHT (howto.html)
// ============================================================================
const howtoForm = document.getElementById("howto-search-form");
const howtoInput = document.getElementById("howto-search-input");
const howtoReset = document.getElementById("howto-search-reset");
const howtoStatus = document.getElementById("howto-search-status");
const howtoSections = Array.from(document.querySelectorAll("[data-howto-section]"));
let refreshHowtoSearch = () => {};

if (howtoInput instanceof HTMLInputElement && howtoSections.length > 0) {
  function applyHowtoFilter(rawQuery) {
    const q = (rawQuery || "").trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    let visibleCount = 0;

    for (const sec of howtoSections) {
      const text = (sec.textContent || "").toLowerCase();
      const match = terms.every((term) => text.includes(term));
      if (match) {
        sec.removeAttribute("hidden");
        visibleCount++;
      } else {
        sec.setAttribute("hidden", "");
      }
    }

    if (howtoReset instanceof HTMLElement) {
      howtoReset.hidden = terms.length === 0;
    }
    if (howtoStatus) {
      howtoStatus.textContent = terms.length === 0
        ? t("ht.searchIdleTpl", { total: howtoSections.length })
        : t("ht.searchMatchTpl", {
            visible: visibleCount,
            total: howtoSections.length,
            query: rawQuery.trim()
          });
    }
  }

  refreshHowtoSearch = () => applyHowtoFilter(howtoInput.value);

  howtoForm?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    applyHowtoFilter(howtoInput.value);
  });

  howtoInput.addEventListener("input", () => {
    applyHowtoFilter(howtoInput.value);
  });

  howtoReset?.addEventListener("click", () => {
    howtoInput.value = "";
    applyHowtoFilter("");
    howtoInput.focus();
  });

  const params = new URLSearchParams(window.location.search);
  const initialQ = params.get("q");
  if (initialQ) {
    howtoInput.value = initialQ;
  }

  const tocLinks = Array.from(document.querySelectorAll(".docs-toc-list a"));
  if (tocLinks.length > 0 && "IntersectionObserver" in window) {
    const linkById = new Map(
      tocLinks.map((a) => [a.getAttribute("href")?.replace(/^#/, "") || "", a])
    );
    const tocIo = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          tocLinks.forEach((a) => a.removeAttribute("aria-current"));
          linkById.get(entry.target.id)?.setAttribute("aria-current", "location");
          break;
        }
      }
    }, { rootMargin: "-18% 0px -68% 0px" });

    howtoSections.forEach((sec) => tocIo.observe(sec));
  }
}

// ============================================================================
// 7. 13-LANGUAGE I18N INITIALIZATION & REACTIVE DYNAMIC STRING SYNC
// ============================================================================
window.addEventListener("tf:langchange", () => {
  refreshRotatorLabels();
  updateThemeUi();
  refreshReleaseLocalizedText();
  refreshHowtoSearch();
  syncNavbarLayout(true);
});

initI18n();
hydrateReleaseFeed();
