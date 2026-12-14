/* KuroCat Plugin Market — 4-Layer Minimal Stage, Blurred Multi-Select Catalog,
 * Drag-to-Cat Live Preview, Bottom Installed Dock, Settings Popover & Validated Packager
 */
(function () {
  'use strict';

  const Viewer = window.KuroPluginViewer;
  const Schema = window.KuroPluginSchema;

  // Data loading state machine (P1-13)
  let pluginsData = [];
  let loadStatus = 'idle'; // 'idle' | 'loading' | 'success' | 'error'
  let loadErrorMsg = '';
  let loadingPromise = null;
  let routeEpoch = 0;

  // Catalog filter & selection state
  let activeCategory = 'all';
  let searchQuery = '';
  let stagedSlugs = [];            // Confirmed floating side-card plugins (ordered)
  let draftSelectedSlugs = new Set(); // Draft selection inside blurred catalog overlay

  // Dock state: plugins that have been dragged/installed onto the cat (checked or unchecked)
  let dockSlugs = [];              // Ordered list of plugins in bottom dock
  let activeCheckedSlugs = new Set(); // Currently checked/retained slugs
  let openSettingsSlug = '';       // Currently open settings popover slug
  let renderedPopoverSignature = ''; // Tracks visible schema keys to avoid unnecessary DOM rebuilds (R4)
  let noticeState = null;          // { type: 'desktop-only' | 'error' | 'not-found', plugin?, slug?, errorInfo? }

  // Focus return / modal tracking (P2-04 / R11)
  let lastCatalogOpener = null;
  let lastSpecOpener = null;
  let lastSubmitOpener = null;
  let customPluginHtml = '';
  let stageSlotResizeObserver = null;

  const FEATURED_ORDER = [
    'pomodoro-timer',
    'paw-cover-privacy',
    'typing-combo-fx',
    'hover-transparent',
    'caps-lock-indicator',
    'skin-swap-theater',
    'app-focus-mood'
  ];

  // Starter plugin HTML that genuinely consumes accentColor, onConfigChange & onLocaleChange (P1-14)
  const STARTER_PLUGIN_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <style>
    :root { --accent: #B45309; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%; height: 100%; background: transparent; pointer-events: none;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
    }
    .badge {
      position: fixed; top: 14px; right: 14px;
      padding: 6px 12px; border-radius: 999px;
      background: rgba(255, 253, 249, 0.94);
      border: 1.5px solid var(--accent);
      color: #17191E; font-size: 12px; font-weight: 600;
      box-shadow: 0 6px 18px rgba(23, 25, 30, 0.09);
      display: inline-flex; align-items: center; gap: 6px;
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  </style>
</head>
<body>
  <div class="badge" id="badge"><span class="dot"></span><span id="txt">KuroCat 插件已就绪</span></div>
  <script>
    (function () {
      const api = window.KuroPlugin;
      const txt = document.getElementById('txt');
      let locale = 'zh';
      let beats = 0;
      let kpm = 0;
      let pluginName = 'My Plugin';

      function applyAccent(c) {
        document.documentElement.style.setProperty('--accent', c || '#B45309');
      }
      function render() {
        if (beats > 0) {
          txt.textContent = locale === 'en'
            ? beats + ' beats · ' + kpm + ' KPM'
            : '已敲击 ' + beats + ' 下 · ' + kpm + ' KPM';
        } else {
          txt.textContent = pluginName;
        }
      }
      api.onInit((ctx) => {
        locale = ctx.locale || 'zh';
        pluginName = ctx.manifest ? (locale === 'en' ? ctx.manifest.nameEn : ctx.manifest.name) : 'My Plugin';
        applyAccent(ctx.config && ctx.config.accentColor);
        render();
      });
      api.onConfigChange((next) => {
        applyAccent(next && next.accentColor);
      });
      api.onLocaleChange((nextLocale) => {
        locale = nextLocale === 'en' ? 'en' : 'zh';
        const m = api.getManifest();
        if (m) pluginName = locale === 'en' ? (m.nameEn || m.name) : m.name;
        render();
      });
      api.onEvent('typingBeat', (ev) => {
        beats += 1;
        kpm = Math.round((ev && ev.kpm) || 0);
        render();
      });
    })();
  </script>
</body>
</html>
`;

  function isEn() {
    return Boolean(window.KuroI18n && window.KuroI18n.lang === 'en');
  }

  function tr(zh, en) {
    return isEn() ? en : zh;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    return /^https?:\/\//i.test(url.trim()) ? url.trim() : '';
  }

  function showToast(msg) {
    if (window.KuroWorkshopAPI && typeof window.KuroWorkshopAPI.showToast === 'function') {
      window.KuroWorkshopAPI.showToast(msg);
    }
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function findPlugin(slug) {
    if (!slug) return null;
    const low = String(slug).toLowerCase();
    return pluginsData.find((p) => String(p.slug || p.id || '').toLowerCase() === low) || null;
  }

  function supportsWebPreview(plugin) {
    return !(plugin && plugin.webPreview && plugin.webPreview.supported === false);
  }

  function pluginTitle(plugin) {
    if (!plugin) return '';
    return tr(plugin.name, plugin.nameEn || plugin.name);
  }

  function pluginDesc(plugin) {
    if (!plugin) return '';
    return tr(plugin.description, plugin.descriptionEn || plugin.description);
  }

  function formatUnit(unit) {
    if (!unit) return '';
    if (unit === 'min') return tr('分钟', 'min');
    if (unit === 'ms') return tr('毫秒', 'ms');
    if (unit === 's') return tr('秒', 's');
    if (unit === 'x') return tr('倍', 'x');
    return unit;
  }

  function formatDurationLabel(totalMinutes) {
    const mins = Math.max(1, Math.round(Number(totalMinutes) || 1));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (isEn()) {
      if (h > 0 && m > 0) return `${h}h ${m}m`;
      if (h > 0) return `${h}h`;
      return `${m}m`;
    }
    if (h > 0 && m > 0) return `${h} 小时 ${m} 分钟`;
    if (h > 0) return `${h} 小时`;
    return `${m} 分钟`;
  }

  function formatPresetChip(minutes) {
    if (minutes >= 60 && minutes % 60 === 0) {
      const h = minutes / 60;
      return isEn() ? `${h}h` : `${h}小时`;
    }
    return isEn() ? `${minutes}m` : `${minutes}分`;
  }

  function setBackgroundInert(inert) {
    const shell = document.querySelector('.studio-shell');
    if (shell && 'inert' in shell) {
      shell.inert = Boolean(inert);
    }
  }

  function setCatalogBackdropInert(inert) {
    const els = [
      document.getElementById('pstage-workspace'),
      document.getElementById('plugins-dock')
    ];
    for (const el of els) {
      if (el && 'inert' in el) el.inert = Boolean(inert);
    }
  }

  function getFocusableElements(root) {
    if (!root) return [];
    const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
    return Array.from(root.querySelectorAll(selector)).filter((el) => {
      if (el.hidden || el.closest('[hidden]')) return false;
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
  }

  function bindModalFocusTrap(modalEl) {
    if (!modalEl || modalEl.dataset.focusTrapBound === '1') return;
    modalEl.dataset.focusTrapBound = '1';
    modalEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || modalEl.hidden) return;
      const focusables = getFocusableElements(modalEl);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !modalEl.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (active === last || !modalEl.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }

  // Exact proportional 360:320 = 1.125 stage box sizing across all viewports (R7)
  function updateCatStageBoxSize() {
    const slot = document.getElementById('plugins-cat-slot');
    const box = document.getElementById('plugins-stage-box');
    if (!slot || !box) return;
    const availW = slot.clientWidth;
    const availH = slot.clientHeight;
    if (availW <= 0 || availH <= 0) return;
    const ratio = 360 / 320; // 1.125
    const maxW = window.innerWidth <= 920 ? 440 : 560;
    const w = Math.max(160, Math.min(maxW, Math.floor(Math.min(availW, availH * ratio))));
    const h = Math.round(w / ratio);
    box.style.width = `${w}px`;
    box.style.height = `${h}px`;
    if (Viewer && typeof Viewer.relayoutInteractiveOverlays === 'function') {
      Viewer.relayoutInteractiveOverlays();
    }
  }

  // Unified 4-state installation status model (R2): 'unchecked' | 'loading' | 'live' | 'error'
  function getPluginInstallState(slug) {
    if (!activeCheckedSlugs.has(slug)) return 'unchecked';
    if (!Viewer || typeof Viewer.getSessionStatus !== 'function') return 'unchecked';
    const st = Viewer.getSessionStatus(slug);
    if (st === 'live' || st === 'loading' || st === 'error') return st;
    return 'unchecked';
  }

  // --- Counts & Topbar Meta ---
  function syncCounts() {
    const total = pluginsData.length;
    const countStr = String(total);
    for (const id of ['nav-count-plugins', 'plaza-plugins-count']) {
      const el = document.getElementById(id);
      if (el) el.textContent = countStr;
    }
    const meta = document.getElementById('topbar-page-meta');
    const pluginsView = document.getElementById('plugins-view');
    if (meta && pluginsView && !pluginsView.hidden) {
      const playable = pluginsData.filter((p) => supportsWebPreview(p)).length;
      meta.textContent = tr(
        `${total} 款插件 · ${playable} 款可在线体验`,
        `${total} plugins · ${playable} playable online`
      );
    }
  }

  // --- Data Loader (idle / loading / success / error with retry) ---
  async function loadPluginsData(forceReload) {
    if (loadStatus === 'success' && !forceReload) return pluginsData;
    if (loadingPromise && !forceReload) return loadingPromise;

    loadStatus = 'loading';
    loadErrorMsg = '';
    renderCatalogGrid();

    loadingPromise = (async () => {
      try {
        const res = await fetch(`./community-plugins/index.json?v=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        pluginsData = Array.isArray(json.plugins) ? json.plugins : [];
        loadStatus = 'success';
      } catch (err) {
        pluginsData = [];
        loadStatus = 'error';
        loadErrorMsg = err && err.message ? err.message : 'Network error';
      } finally {
        loadingPromise = null;
      }

      syncCounts();
      renderCategoryFilters();
      renderCatalogGrid();
      renderSideCards();
      renderDock();

      if (Viewer && typeof Viewer.preloadCoverSkins === 'function') {
        Viewer.preloadCoverSkins().then(() => {
          redrawVisibleCoverCanvases();
        });
      }
      return pluginsData;
    })();

    return loadingPromise;
  }

  function redrawVisibleCoverCanvases() {
    if (!Viewer) return;
    document.querySelectorAll('canvas[data-cover-slug]').forEach((cv) => {
      const plugin = findPlugin(cv.dataset.coverSlug);
      if (plugin) Viewer.renderPluginCoverCanvas(cv, plugin);
    });
  }

  // --- Layer 2: Blurred-Backdrop All-Plugins Multi-Select Overlay ---
  function renderCategoryFilters() {
    const row = document.getElementById('plugins-filter-row');
    if (!row) return;
    row.innerHTML = '';

    const cats = [
      { id: 'all', zh: `全部 (${pluginsData.length})`, en: `All (${pluginsData.length})` },
      { id: 'productivity', zh: '效率', en: 'Productivity' },
      { id: 'fx', zh: '特效', en: 'FX' },
      { id: 'visual', zh: '视觉', en: 'Visual' },
      { id: 'privacy', zh: '隐私', en: 'Privacy' },
      { id: 'stream', zh: '直播', en: 'Stream' }
    ];

    for (const c of cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pcatalog-pill' + (activeCategory === c.id ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', activeCategory === c.id ? 'true' : 'false');
      btn.textContent = tr(c.zh, c.en);
      btn.addEventListener('click', () => {
        activeCategory = c.id;
        renderCategoryFilters();
        renderCatalogGrid();
      });
      row.appendChild(btn);
    }
  }

  function matchesSearch(item, q) {
    if (!q) return true;
    const hay = [
      item.name,
      item.nameEn,
      item.author,
      item.description,
      item.descriptionEn,
      item.slug,
      ...(item.tags || []),
      ...(item.tagsEn || [])
    ].join(' ').toLowerCase();
    return hay.includes(q);
  }

  function updateCatalogSelectionFooter() {
    const countEl = document.getElementById('pcatalog-selected-count');
    const clearBtn = document.getElementById('btn-catalog-clear');
    const n = draftSelectedSlugs.size;
    if (countEl) {
      countEl.textContent = tr(`已选择 ${n} 个插件`, `${n} selected`);
    }
    if (clearBtn) {
      clearBtn.hidden = n === 0;
      clearBtn.textContent = tr('清空选择', 'Clear');
    }
  }

  function createCatalogCard(plugin) {
    const selected = draftSelectedSlugs.has(plugin.slug);
    const supportsWeb = supportsWebPreview(plugin);

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'pcatalog-card' + (selected ? ' is-selected' : '') + (supportsWeb ? '' : ' is-desktop-only');
    card.dataset.pluginSlug = plugin.slug;
    card.setAttribute('aria-pressed', selected ? 'true' : 'false');

    const media = document.createElement('div');
    media.className = 'pcatalog-card-media';

    if (plugin.previewPath) {
      const img = document.createElement('img');
      img.src = plugin.previewPath;
      img.alt = pluginTitle(plugin);
      img.loading = 'lazy';
      media.appendChild(img);
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 320;
      canvas.className = 'pcatalog-cover-canvas';
      canvas.dataset.coverSlug = plugin.slug;
      media.appendChild(canvas);
      if (Viewer) Viewer.renderPluginCoverCanvas(canvas, plugin);
    }

    const check = document.createElement('span');
    check.className = 'pcatalog-check';
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.4 6.4 11.4 12.8 4.8"/></svg>';
    media.appendChild(check);

    const body = document.createElement('div');
    body.className = 'pcatalog-card-body';

    const title = document.createElement('h3');
    title.className = 'pcatalog-card-title';
    title.setAttribute('data-no-i18n', '');
    title.textContent = pluginTitle(plugin);

    const desc = document.createElement('p');
    desc.className = 'pcatalog-card-desc';
    desc.setAttribute('data-no-i18n', '');
    desc.textContent = pluginDesc(plugin);

    body.appendChild(title);
    body.appendChild(desc);

    card.appendChild(media);
    card.appendChild(body);

    card.addEventListener('click', () => {
      if (draftSelectedSlugs.has(plugin.slug)) {
        draftSelectedSlugs.delete(plugin.slug);
      } else {
        draftSelectedSlugs.add(plugin.slug);
      }
      const nowSelected = draftSelectedSlugs.has(plugin.slug);
      card.classList.toggle('is-selected', nowSelected);
      card.setAttribute('aria-pressed', nowSelected ? 'true' : 'false');
      updateCatalogSelectionFooter();
    });

    return card;
  }

  function renderCatalogGrid() {
    const grid = document.getElementById('plugins-grid');
    const stateBox = document.getElementById('plugins-catalog-state');
    if (!grid || !stateBox) return;

    if (loadStatus === 'loading') {
      grid.innerHTML = '';
      stateBox.hidden = false;
      stateBox.innerHTML = `<p>${escapeHtml(tr('正在加载插件列表…', 'Loading plugins…'))}</p>`;
      return;
    }

    if (loadStatus === 'error') {
      grid.innerHTML = '';
      stateBox.hidden = false;
      stateBox.innerHTML = `
        <p>${escapeHtml(tr('插件列表加载失败，请重试。', 'Could not load plugins. Please try again.'))}</p>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-plugins-retry-load">${escapeHtml(tr('重新加载', 'Retry'))}</button>
      `;
      const retryBtn = stateBox.querySelector('#btn-plugins-retry-load');
      if (retryBtn) retryBtn.addEventListener('click', () => loadPluginsData(true));
      return;
    }

    const filtered = pluginsData
      .filter((item) => {
        if (activeCategory !== 'all' && item.category !== activeCategory) return false;
        return matchesSearch(item, searchQuery);
      })
      .slice()
      .sort((a, b) => {
        const ia = FEATURED_ORDER.indexOf(a.slug);
        const ib = FEATURED_ORDER.indexOf(b.slug);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });

    grid.innerHTML = '';
    if (filtered.length === 0) {
      stateBox.hidden = false;
      stateBox.innerHTML = `
        <p>${escapeHtml(tr('没有找到匹配的插件。', 'No matching plugins found.'))}</p>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-plugins-clear-filters">${escapeHtml(tr('清空筛选', 'Clear filters'))}</button>
      `;
      const clearBtn = stateBox.querySelector('#btn-plugins-clear-filters');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          activeCategory = 'all';
          searchQuery = '';
          const inp = document.getElementById('plugins-search-input');
          if (inp) inp.value = '';
          renderCategoryFilters();
          renderCatalogGrid();
        });
      }
      return;
    }

    stateBox.hidden = true;
    for (const item of filtered) {
      grid.appendChild(createCatalogCard(item));
    }
    updateCatalogSelectionFooter();
  }

  function openCatalogOverlay(openerEl) {
    const overlay = document.getElementById('plugins-catalog-overlay');
    const workspace = document.getElementById('pstage-workspace');
    const expandBtn = document.getElementById('btn-expand-all-plugins');
    if (!overlay) return;

    closeSettingsPopover();
    lastCatalogOpener = openerEl || document.activeElement;
    draftSelectedSlugs = new Set(stagedSlugs);
    renderCategoryFilters();
    renderCatalogGrid();
    updateCatalogSelectionFooter();

    overlay.hidden = false;
    if (workspace) workspace.classList.add('is-blurred');
    const dock = document.getElementById('plugins-dock');
    if (dock) dock.classList.add('is-blurred');
    if (expandBtn) expandBtn.setAttribute('aria-expanded', 'true');
    setCatalogBackdropInert(true);

    const closeBtn = document.getElementById('btn-close-catalog-overlay');
    if (closeBtn) closeBtn.focus();
  }

  function closeCatalogOverlay(restoreFocus) {
    const overlay = document.getElementById('plugins-catalog-overlay');
    const workspace = document.getElementById('pstage-workspace');
    const expandBtn = document.getElementById('btn-expand-all-plugins');
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    if (workspace) workspace.classList.remove('is-blurred');
    const dock = document.getElementById('plugins-dock');
    if (dock) dock.classList.remove('is-blurred');
    if (expandBtn) expandBtn.setAttribute('aria-expanded', 'false');
    setCatalogBackdropInert(false);

    if (restoreFocus !== false && lastCatalogOpener && typeof lastCatalogOpener.focus === 'function') {
      try { lastCatalogOpener.focus(); } catch (_) {}
    }
    lastCatalogOpener = null;
  }

  function confirmCatalogSelection() {
    const nextStaged = [];
    // Preserve existing order for kept slugs, append newly chosen ones in featured order
    for (const s of stagedSlugs) {
      if (draftSelectedSlugs.has(s)) nextStaged.push(s);
    }
    const orderedCatalog = pluginsData.slice().sort((a, b) => {
      const ia = FEATURED_ORDER.indexOf(a.slug);
      const ib = FEATURED_ORDER.indexOf(b.slug);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });
    for (const p of orderedCatalog) {
      if (draftSelectedSlugs.has(p.slug) && !nextStaged.includes(p.slug)) {
        nextStaged.push(p.slug);
      }
    }

    // If a plugin was explicitly unchecked from catalog, cleanly unmount it if currently active
    for (const prevSlug of stagedSlugs) {
      if (!draftSelectedSlugs.has(prevSlug)) {
        uninstallSlugCompletely(prevSlug);
      }
    }

    stagedSlugs = nextStaged;
    closeCatalogOverlay(true);
    renderSideCards();
    renderDock();
  }

  // --- Layer 3: Symmetrical Floating Side Cards + Drag-to-Cat Gesture ---
  let dragSession = null;

  function isPointOverDropZone(clientX, clientY) {
    const box = document.getElementById('plugins-stage-box');
    if (!box) return false;
    const r = box.getBoundingClientRect();
    const pad = 28;
    return clientX >= r.left - pad && clientX <= r.right + pad && clientY >= r.top - pad && clientY <= r.bottom + pad;
  }

  function setDropHalo(visible, plugin, isHoveringDrop) {
    const halo = document.getElementById('pstage-drop-halo');
    const pill = document.getElementById('pstage-drop-pill');
    const box = document.getElementById('plugins-stage-box');
    if (!halo || !pill || !box) return;
    halo.hidden = !visible;
    box.classList.toggle('is-drop-ready', Boolean(visible));
    box.classList.toggle('is-drop-hover', Boolean(visible && isHoveringDrop));
    if (visible && plugin) {
      const name = pluginTitle(plugin);
      pill.textContent = isHoveringDrop
        ? tr(`松手为小猫装上「${name}」`, `Drop to try "${name}"`)
        : tr(`拖到小猫身上预览「${name}」`, `Drag onto KuroCat to try "${name}"`);
    }
  }

  function startCardPointerDrag(e, plugin, cardEl) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target && e.target.closest && e.target.closest('.pside-remove-btn')) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let ghostEl = null;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (ghostEl) {
        ghostEl.remove();
        ghostEl = null;
      }
      cardEl.classList.remove('is-dragging');
      setDropHalo(false, null, false);
      dragSession = null;
    };

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 6) {
        dragging = true;
        cardEl.classList.add('is-dragging');
        ghostEl = document.createElement('div');
        ghostEl.className = 'pdrag-ghost';
        ghostEl.innerHTML = `<span class="pdrag-ghost-name">${escapeHtml(pluginTitle(plugin))}</span>`;
        document.body.appendChild(ghostEl);
        setDropHalo(true, plugin, isPointOverDropZone(ev.clientX, ev.clientY));
      }
      if (dragging && ghostEl) {
        ghostEl.style.transform = `translate(${Math.round(ev.clientX - 74)}px, ${Math.round(ev.clientY - 24)}px)`;
        setDropHalo(true, plugin, isPointOverDropZone(ev.clientX, ev.clientY));
      }
    };

    const onUp = (ev) => {
      const wasDragging = dragging;
      const droppedOnCat = wasDragging && isPointOverDropZone(ev.clientX, ev.clientY);
      cleanup();
      if (droppedOnCat) {
        activatePluginOnCat(plugin);
      } else if (!wasDragging) {
        // Short click fallback: smoothly mount/activate on cat!
        activatePluginOnCat(plugin);
      }
    };

    const onCancel = () => cleanup();

    dragSession = { plugin, cleanup };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function createFloatingSideCard(plugin, compactMobile) {
    const slug = plugin.slug;
    const supportsWeb = supportsWebPreview(plugin);
    const installState = supportsWeb ? getPluginInstallState(slug) : 'desktop-only';
    const isLive = installState === 'live';
    const isError = installState === 'error';
    const isLoading = installState === 'loading';

    const card = document.createElement('div');
    card.className = 'pside-card'
      + (compactMobile ? ' is-compact' : '')
      + (isLive ? ' is-active' : '')
      + (isError ? ' is-error' : '')
      + (isLoading ? ' is-loading' : '')
      + (supportsWeb ? '' : ' is-desktop-only');
    card.dataset.pluginSlug = slug;
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', tr(
      `${pluginTitle(plugin)}，拖到小猫身上或按回车预览`,
      `${pluginTitle(plugin)}, drag onto cat or press Enter to preview`
    ));

    const media = document.createElement('div');
    media.className = 'pside-card-media';
    const canvas = document.createElement('canvas');
    canvas.width = compactMobile ? 144 : 270;
    canvas.height = compactMobile ? 96 : 180;
    canvas.className = 'pside-cover-canvas';
    canvas.dataset.coverSlug = slug;
    media.appendChild(canvas);
    if (Viewer) Viewer.renderPluginCoverCanvas(canvas, plugin);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'pside-remove-btn';
    removeBtn.setAttribute('aria-label', tr(`移除 ${pluginTitle(plugin)}`, `Remove ${pluginTitle(plugin)}`));
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stagedSlugs = stagedSlugs.filter((s) => s !== slug);
      uninstallSlugCompletely(slug);
      renderSideCards();
      renderDock();
    });

    const meta = document.createElement('div');
    meta.className = 'pside-card-meta';
    const nameEl = document.createElement('div');
    nameEl.className = 'pside-card-name';
    nameEl.setAttribute('data-no-i18n', '');
    nameEl.textContent = pluginTitle(plugin);

    const statusEl = document.createElement('div');
    statusEl.className = 'pside-card-status';
    if (!supportsWeb) {
      statusEl.innerHTML = `<span class="pside-dot is-desktop"></span><span>${escapeHtml(tr('仅桌面端 · 查看原因', 'Desktop only'))}</span>`;
    } else if (isLive) {
      statusEl.innerHTML = `<span class="pside-dot is-live"></span><span>${escapeHtml(tr('已在小猫身上', 'Active on cat'))}</span>`;
    } else if (isLoading) {
      statusEl.innerHTML = `<span class="pside-dot is-loading"></span><span>${escapeHtml(tr('加载中…', 'Loading…'))}</span>`;
    } else if (isError) {
      statusEl.innerHTML = `<span class="pside-dot is-error"></span><span>${escapeHtml(tr('运行异常 · 重试', 'Error · Retry'))}</span>`;
    } else {
      statusEl.innerHTML = `<span class="pside-dot"></span><span>${escapeHtml(tr('拖到小猫身上', 'Drag onto cat'))}</span>`;
    }

    meta.appendChild(nameEl);
    meta.appendChild(statusEl);

    if (compactMobile) {
      card.appendChild(media);
      card.appendChild(meta);
      card.appendChild(removeBtn);
    } else {
      media.appendChild(removeBtn);
      card.appendChild(media);
      card.appendChild(meta);
    }

    card.addEventListener('pointerdown', (e) => startCardPointerDrag(e, plugin, card));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activatePluginOnCat(plugin);
      }
    });

    return card;
  }

  function renderSideCards() {
    const leftRail = document.getElementById('plugins-side-left');
    const rightRail = document.getElementById('plugins-side-right');
    const mobileRail = document.getElementById('plugins-mobile-rail');
    if (!leftRail || !rightRail) return;

    leftRail.innerHTML = '';
    rightRail.innerHTML = '';
    if (mobileRail) mobileRail.innerHTML = '';

    const validPlugins = stagedSlugs.map((s) => findPlugin(s)).filter(Boolean);
    if (validPlugins.length === 0) {
      leftRail.hidden = true;
      rightRail.hidden = true;
      if (mobileRail) mobileRail.hidden = true;
      requestAnimationFrame(updateCatStageBoxSize);
      return;
    }

    validPlugins.forEach((plugin, idx) => {
      const card = createFloatingSideCard(plugin, false);
      if (idx % 2 === 0) leftRail.appendChild(card);
      else rightRail.appendChild(card);
      if (mobileRail) {
        mobileRail.appendChild(createFloatingSideCard(plugin, true));
      }
    });

    leftRail.hidden = leftRail.children.length === 0;
    rightRail.hidden = rightRail.children.length === 0;
    if (mobileRail) mobileRail.hidden = validPlugins.length === 0;
    requestAnimationFrame(updateCatStageBoxSize);
  }

  // --- Activating / Checking / Unchecking Plugins on Cat ---
  function activatePluginOnCat(plugin) {
    if (!plugin || !Viewer) return;
    const slug = plugin.slug;
    if (!stagedSlugs.includes(slug)) {
      stagedSlugs.push(slug);
    }

    if (!supportsWebPreview(plugin)) {
      // Desktop-only plugin: show clear non-modal reason card beside the cat (P1-17)
      noticeState = { type: 'desktop-only', plugin };
      renderNoticeCard();
      renderSideCards();
      return;
    }

    if (!dockSlugs.includes(slug)) {
      dockSlugs.push(slug);
    }
    activeCheckedSlugs.add(slug);
    if (noticeState && (noticeState.type === 'not-found' || noticeState.slug === slug)) {
      noticeState = null;
      renderNoticeCard();
    }

    Viewer.mountPlugin(plugin);
    renderSideCards();
    renderDock();
    syncContextualBars();
  }

  function toggleDockPluginChecked(slug, checked) {
    const plugin = findPlugin(slug);
    if (!plugin || !Viewer) return;
    if (checked) {
      activeCheckedSlugs.add(slug);
      Viewer.mountPlugin(plugin);
    } else {
      activeCheckedSlugs.delete(slug);
      if (openSettingsSlug === slug) closeSettingsPopover();
      Viewer.unmountPlugin(slug);
      if (noticeState && noticeState.slug === slug) {
        noticeState = null;
        renderNoticeCard();
      }
    }
    renderSideCards();
    renderDock();
    syncContextualBars();
  }

  function uninstallSlugCompletely(slug) {
    activeCheckedSlugs.delete(slug);
    dockSlugs = dockSlugs.filter((s) => s !== slug);
    if (openSettingsSlug === slug) closeSettingsPopover();
    if (Viewer) Viewer.unmountPlugin(slug);
    if (noticeState && (noticeState.slug === slug || (noticeState.plugin && noticeState.plugin.slug === slug))) {
      noticeState = null;
      renderNoticeCard();
    }
    syncContextualBars();
  }

  // --- Contextual Natural Interaction Bars & Non-Modal Notice Card ---
  function syncContextualBars() {
    if (!Viewer) return;
    const skinBar = document.getElementById('pstage-skin-bar');
    const pwBar = document.getElementById('pstage-password-bar');
    const pwInput = document.getElementById('pstage-password-input');
    const capsBar = document.getElementById('pstage-caps-bar');
    const capsBtn = document.getElementById('btn-pstage-caps-toggle');

    const hasTheater = Viewer.isMounted('skin-swap-theater');
    const hasPrivacy = Viewer.isMounted('paw-cover-privacy');
    const hasCaps = Viewer.isMounted('caps-lock-indicator');

    if (skinBar) {
      skinBar.hidden = !hasTheater;
      if (hasTheater) {
        const curSkin = Viewer.getActiveSkinId();
        skinBar.querySelectorAll('[data-stage-skin]').forEach((btn) => {
          const active = btn.dataset.stageSkin === curSkin;
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      }
    }

    if (pwBar) {
      const wasVisible = !pwBar.hidden;
      pwBar.hidden = !hasPrivacy;
      if (!hasPrivacy && wasVisible && pwInput) {
        pwInput.value = '';
        Viewer.setPasswordExperienceActive(false);
      }
    }

    if (capsBar && capsBtn) {
      capsBar.hidden = !hasCaps;
      if (hasCaps) {
        const eff = Viewer.getEffectiveCapsState();
        const isOn = eff === 'on';
        capsBtn.classList.toggle('is-on', isOn);
        capsBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        const hintEl = document.getElementById('pstage-caps-hint');
        if (hintEl) {
          hintEl.textContent = isOn ? tr('大写已开', 'ON') : tr('点击体验', 'Click to test');
        }
      }
    }
  }

  function renderNoticeCard() {
    const slot = document.getElementById('pstage-notice-slot');
    if (!slot) return;

    if (!noticeState) {
      slot.hidden = true;
      slot.innerHTML = '';
      return;
    }

    slot.hidden = false;

    if (noticeState.type === 'desktop-only' && noticeState.plugin) {
      const p = noticeState.plugin;
      const wp = p.webPreview || {};
      const reason = tr(wp.reason, wp.reasonEn || wp.reason);
      const caps = (wp.requiredNativeCapabilities || []).map((capId) => {
        const meta = Viewer && Viewer.NATIVE_CAP_META[capId];
        return meta ? tr(meta.zh, meta.en) : tr('桌面端系统能力', 'Desktop system capability');
      });

      slot.innerHTML = `
        <div class="pstage-reason-card">
          <div class="pstage-reason-head">
            <span class="pstage-reason-badge">${escapeHtml(tr('仅桌面端 · 支持准备中', 'Desktop Only · Coming Soon'))}</span>
            <button type="button" class="pstage-reason-close" id="btn-pstage-notice-close" aria-label="${escapeHtml(tr('关闭提示', 'Dismiss'))}">×</button>
          </div>
          <h4>${escapeHtml(pluginTitle(p))}</h4>
          <p class="pstage-reason-copy">${escapeHtml(reason)}</p>
          ${caps.length ? `<ul class="pstage-reason-caps">${caps.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>` : ''}
          <div class="pstage-reason-actions">
            <button type="button" class="btn btn-secondary btn-xs" id="btn-reason-download">${escapeHtml(tr('保存示例插件包', 'Save Example Package'))}</button>
            <button type="button" class="btn btn-ghost btn-xs" id="btn-reason-dismiss">${escapeHtml(tr('知道了', 'Got it'))}</button>
          </div>
        </div>
      `;
      slot.querySelector('#btn-pstage-notice-close').addEventListener('click', () => {
        noticeState = null;
        renderNoticeCard();
      });
      slot.querySelector('#btn-reason-dismiss').addEventListener('click', () => {
        noticeState = null;
        renderNoticeCard();
      });
      slot.querySelector('#btn-reason-download').addEventListener('click', () => {
        if (Viewer) Viewer.packageKuroplugin(p);
      });
      return;
    }

    if (noticeState.type === 'error' && noticeState.plugin) {
      const p = noticeState.plugin;
      const info = noticeState.errorInfo || {};
      slot.innerHTML = `
        <div class="pstage-reason-card is-error">
          <div class="pstage-reason-head">
            <span class="pstage-reason-badge is-error">${escapeHtml(tr('预览未能启动', 'Preview Unavailable'))}</span>
            <button type="button" class="pstage-reason-close" id="btn-pstage-notice-close" aria-label="${escapeHtml(tr('关闭提示', 'Dismiss'))}">×</button>
          </div>
          <h4>${escapeHtml(pluginTitle(p))}</h4>
          <p class="pstage-reason-copy">${escapeHtml(info.message || tr('预览暂时未能启动，可点击重试。', 'Preview could not start. Please try again.'))}</p>
          ${info.diagnostic ? `<details class="pstage-diag-fold"><summary>${escapeHtml(tr('诊断信息', 'Diagnostic info'))}</summary><code>${escapeHtml(info.code || 'ERROR')}: ${escapeHtml(info.diagnostic)}</code></details>` : ''}
          <div class="pstage-reason-actions">
            <button type="button" class="btn btn-primary btn-xs" id="btn-error-retry">${escapeHtml(tr('重试', 'Retry'))}</button>
            <button type="button" class="btn btn-secondary btn-xs" id="btn-error-remove">${escapeHtml(tr('取消勾选', 'Uncheck'))}</button>
          </div>
        </div>
      `;
      slot.querySelector('#btn-pstage-notice-close').addEventListener('click', () => {
        noticeState = null;
        renderNoticeCard();
      });
      slot.querySelector('#btn-error-retry').addEventListener('click', () => {
        noticeState = null;
        renderNoticeCard();
        activatePluginOnCat(p);
      });
      slot.querySelector('#btn-error-remove').addEventListener('click', () => {
        toggleDockPluginChecked(p.slug, false);
        noticeState = null;
        renderNoticeCard();
      });
      return;
    }

    if (noticeState.type === 'not-found') {
      slot.innerHTML = `
        <div class="pstage-reason-card">
          <div class="pstage-reason-head">
            <span class="pstage-reason-badge">${escapeHtml(tr('找不到插件', 'Not Found'))}</span>
            <button type="button" class="pstage-reason-close" id="btn-pstage-notice-close" aria-label="${escapeHtml(tr('关闭提示', 'Dismiss'))}">×</button>
          </div>
          <h4>${escapeHtml(tr('这个插件暂时找不到', 'This plugin could not be found'))}</h4>
          <p class="pstage-reason-copy">${escapeHtml(tr('链接可能已失效，你可以打开全部插件列表挑选体验。', 'The link may be invalid. Browse all available plugins instead.'))}</p>
          <div class="pstage-reason-actions">
            <button type="button" class="btn btn-primary btn-xs" id="btn-notfound-browse">${escapeHtml(tr('展开全部插件', 'Browse All Plugins'))}</button>
          </div>
        </div>
      `;
      slot.querySelector('#btn-pstage-notice-close').addEventListener('click', () => {
        noticeState = null;
        renderNoticeCard();
      });
      slot.querySelector('#btn-notfound-browse').addEventListener('click', (e) => {
        noticeState = null;
        renderNoticeCard();
        openCatalogOverlay(e.currentTarget);
      });
    }
  }

  // --- Layer 4: Bottom Installed Plugins Dock + Schema-Driven Settings Popover ---
  function renderDock() {
    const countEl = document.getElementById('plugins-installed-count');
    const extraEl = document.getElementById('plugins-dock-extra');
    const dotEl = document.getElementById('plugins-dock-dot');
    const listEl = document.getElementById('plugins-dock-list');
    if (!countEl || !listEl) return;

    let liveCount = 0;
    let loadingCount = 0;
    let errorCount = 0;
    for (const s of activeCheckedSlugs) {
      if (!findPlugin(s)) continue;
      const st = getPluginInstallState(s);
      if (st === 'live') liveCount += 1;
      else if (st === 'loading') loadingCount += 1;
      else if (st === 'error') errorCount += 1;
    }

    countEl.textContent = tr(
      `已安装 ${liveCount} 个插件`,
      `${liveCount} ${liveCount === 1 ? 'plugin' : 'plugins'} installed`
    );
    if (dotEl) dotEl.classList.toggle('is-active', liveCount > 0);

    if (extraEl) {
      const parts = [];
      if (loadingCount > 0) parts.push(tr(`${loadingCount} 加载中`, `${loadingCount} loading`));
      if (errorCount > 0) parts.push(tr(`${errorCount} 异常`, `${errorCount} error`));
      extraEl.textContent = parts.join(' · ');
      extraEl.classList.toggle('is-error', errorCount > 0);
      extraEl.hidden = parts.length === 0;
    }

    listEl.innerHTML = '';
    const validDock = dockSlugs.map((s) => findPlugin(s)).filter(Boolean);

    if (validDock.length === 0) {
      const hint = document.createElement('span');
      hint.className = 'pstage-dock-empty';
      const isNarrow = window.innerWidth <= 520;
      if (stagedSlugs.length > 0) {
        hint.textContent = isNarrow
          ? tr('拖到小猫身上，立即体验', 'Drag onto cat to try')
          : tr('把两侧插件卡片拖到小猫身上即可实时预览', 'Drag a side card onto KuroCat to preview it live');
      } else {
        hint.textContent = isNarrow
          ? tr('点右上角「展开全部插件」挑选', 'Tap "All Plugins" to pick')
          : tr('点击右上角「展开全部插件」选择并装到小猫身上', 'Click "All Plugins" at top-right to pick plugins');
      }
      listEl.appendChild(hint);
      return;
    }

    for (const plugin of validDock) {
      const slug = plugin.slug;
      const checked = activeCheckedSlugs.has(slug);
      const installState = getPluginInstallState(slug);
      const hasSettings = Array.isArray(plugin.settingsSchema) && plugin.settingsSchema.length > 0;

      const chip = document.createElement('div');
      chip.className = 'pdock-chip'
        + (checked ? ' is-checked' : ' is-unchecked')
        + (installState === 'error' ? ' is-error' : '')
        + (installState === 'loading' ? ' is-loading' : '')
        + (openSettingsSlug === slug ? ' is-settings-open' : '');
      chip.dataset.dockSlug = slug;
      chip.dataset.installState = installState;

      const checkLabel = document.createElement('label');
      checkLabel.className = 'pdock-check-label';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = checked;
      cb.setAttribute('aria-label', tr(`保留或取消「${pluginTitle(plugin)}」`, `Keep or uncheck ${pluginTitle(plugin)}`));
      cb.addEventListener('change', () => toggleDockPluginChecked(slug, cb.checked));

      const nameSpan = document.createElement('span');
      nameSpan.className = 'pdock-name';
      nameSpan.setAttribute('data-no-i18n', '');
      nameSpan.textContent = pluginTitle(plugin);

      checkLabel.appendChild(cb);
      if (installState === 'error') {
        const errDot = document.createElement('span');
        errDot.className = 'pdock-status-err';
        errDot.title = tr('运行异常', 'Error');
        checkLabel.appendChild(errDot);
      } else if (installState === 'loading') {
        const loadDot = document.createElement('span');
        loadDot.className = 'pdock-status-loading';
        loadDot.title = tr('加载中', 'Loading');
        checkLabel.appendChild(loadDot);
      }
      checkLabel.appendChild(nameSpan);
      chip.appendChild(checkLabel);

      const actions = document.createElement('div');
      actions.className = 'pdock-actions';

      if (installState === 'error') {
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'pdock-icon-btn is-retry';
        retryBtn.title = tr('重试', 'Retry');
        retryBtn.setAttribute('aria-label', tr(`重试 ${pluginTitle(plugin)}`, `Retry ${pluginTitle(plugin)}`));
        retryBtn.textContent = '↻';
        retryBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          activatePluginOnCat(plugin);
        });
        actions.appendChild(retryBtn);
      } else if (hasSettings && checked && installState === 'live') {
        const gearBtn = document.createElement('button');
        gearBtn.type = 'button';
        gearBtn.className = 'pdock-icon-btn' + (openSettingsSlug === slug ? ' active' : '');
        gearBtn.title = tr('体验设置', 'Settings');
        gearBtn.setAttribute('aria-label', tr(`${pluginTitle(plugin)} 设置`, `${pluginTitle(plugin)} settings`));
        gearBtn.setAttribute('aria-expanded', openSettingsSlug === slug ? 'true' : 'false');
        gearBtn.innerHTML = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="2.7"/><path d="M10 3.2v1.6M10 15.2v1.6M3.2 10h1.6M15.2 10h1.6M5.2 5.2l1.1 1.1M13.7 13.7l1.1 1.1M14.8 5.2l-1.1 1.1M6.3 13.7l-1.1 1.1"/></svg>';
        gearBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (openSettingsSlug === slug) closeSettingsPopover();
          else openSettingsPopover(slug);
        });
        actions.appendChild(gearBtn);
      }

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'pdock-icon-btn';
      dlBtn.title = tr('下载插件包', 'Download .kuroplugin');
      dlBtn.setAttribute('aria-label', tr(`下载 ${pluginTitle(plugin)}`, `Download ${pluginTitle(plugin)}`));
      dlBtn.innerHTML = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.5v9M6.5 9.5 10 13l3.5-3.5M4 15.8h12"/></svg>';
      dlBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (Viewer) Viewer.packageKuroplugin(plugin);
      });
      actions.appendChild(dlBtn);

      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'pdock-icon-btn';
      shareBtn.title = tr('分享插件', 'Share plugin');
      shareBtn.setAttribute('aria-label', tr(`复制 ${pluginTitle(plugin)} 链接`, `Share ${pluginTitle(plugin)}`));
      shareBtn.innerHTML = '<svg viewBox="0 0 20 20" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 11.5 11.5 8.5M7.2 9.4l-1.8 1.8a2.5 2.5 0 0 0 3.5 3.5l1.8-1.8M12.8 10.6l1.8-1.8a2.5 2.5 0 0 0-3.5-3.5L9.3 7.1"/></svg>';
      shareBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const url = `${window.location.origin}${window.location.pathname}#plugins/${slug}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(() => {
            showToast(tr('已复制插件分享链接', 'Plugin link copied'));
          }).catch(() => showToast(url));
        } else {
          showToast(url);
        }
      });
      actions.appendChild(shareBtn);

      chip.appendChild(actions);
      listEl.appendChild(chip);
    }
  }

  function closeSettingsPopover() {
    openSettingsSlug = '';
    renderedPopoverSignature = '';
    const pop = document.getElementById('plugins-settings-popover');
    if (pop) {
      pop.hidden = true;
      pop.innerHTML = '';
    }
    renderDock();
  }

  function computeVisibleKeysSignature(plugin, config) {
    const schema = Array.isArray(plugin && plugin.settingsSchema) ? plugin.settingsSchema : [];
    const vis = [];
    for (const item of schema) {
      if (!Schema || Schema.evaluateVisibleWhen(item, config)) {
        vis.push(item.key);
      }
    }
    return `${plugin.slug}|${isEn() ? 'en' : 'zh'}|${vis.join(',')}`;
  }

  function formatNumberSettingValue(item, n) {
    if (item.key === 'hoverOpacity') return `${Math.round(Number(n) * 100)}%`;
    const unit = formatUnit(item.unit);
    return unit ? `${n} ${unit}` : String(n);
  }

  // Incremental DOM value sync inside Settings Popover — preserves pointer capture, focus & scrollTop (R4)!
  function syncSettingsPopoverValues(slug, plugin, config) {
    const pop = document.getElementById('plugins-settings-popover');
    if (!pop || pop.hidden) return;
    const schema = Array.isArray(plugin.settingsSchema) ? plugin.settingsSchema : [];
    const activeEl = document.activeElement;

    for (const item of schema) {
      if (Schema && !Schema.evaluateVisibleWhen(item, config)) continue;
      const val = config[item.key];
      const inputId = `pset-${slug}-${item.key}`;

      if (item.type === 'number' && item.widget === 'duration') {
        const mins = Math.max(item.min || 1, Math.min(item.max || 720, Math.round(Number(val) || 1)));
        const hEl = pop.querySelector(`#${inputId}-h`);
        const mEl = pop.querySelector(`#${inputId}-m`);
        if (hEl && activeEl !== hEl) hEl.value = String(Math.floor(mins / 60));
        if (mEl && activeEl !== mEl) mEl.value = String(mins % 60);
        const valEl = pop.querySelector(`[data-val-for="${item.key}"]`);
        if (valEl) valEl.textContent = formatDurationLabel(mins);
        pop.querySelectorAll(`[data-preset-for="${item.key}"]`).forEach((btn) => {
          const match = Number(btn.dataset.presetVal) === mins;
          btn.classList.toggle('active', match);
          btn.setAttribute('aria-pressed', match ? 'true' : 'false');
        });
      } else if (item.type === 'number') {
        const range = pop.querySelector(`#${inputId}`);
        if (range && activeEl !== range) range.value = String(val);
        const valEl = pop.querySelector(`[data-val-for="${item.key}"]`);
        if (valEl) valEl.textContent = formatNumberSettingValue(item, val);
      } else if (item.type === 'boolean') {
        const cb = pop.querySelector(`#${inputId}`);
        if (cb) cb.checked = Boolean(val);
      } else if (item.type === 'color') {
        const inp = pop.querySelector(`#${inputId}`);
        const norm = (Schema && Schema.normalizeHexColor(val)) || '#B45309';
        if (inp && activeEl !== inp) inp.value = norm;
      } else if (item.type === 'select') {
        const segBtns = pop.querySelectorAll(`[data-seg-for="${item.key}"]`);
        if (segBtns.length) {
          segBtns.forEach((b) => {
            const act = b.dataset.segVal === val;
            b.classList.toggle('active', act);
            b.setAttribute('aria-pressed', act ? 'true' : 'false');
          });
        } else {
          const sel = pop.querySelector(`#${inputId}`);
          if (sel && activeEl !== sel) sel.value = String(val);
        }
      }
    }
  }

  function renderDurationControl(slug, item, currentVal) {
    const minVal = item.min || 1;
    const maxVal = item.max || 720;
    const curMin = Math.max(minVal, Math.min(maxVal, Math.round(Number(currentVal) || minVal)));
    const maxH = Math.floor(maxVal / 60);
    let h = Math.floor(curMin / 60);
    let m = curMin % 60;

    const wrap = document.createElement('div');
    wrap.className = 'pset-field pset-duration-field';

    const head = document.createElement('div');
    head.className = 'pset-field-head';
    const lbl = document.createElement('label');
    lbl.htmlFor = `pset-${slug}-${item.key}-h`;
    lbl.textContent = tr(item.label, item.labelEn);
    const valBadge = document.createElement('span');
    valBadge.className = 'pset-val tabular';
    valBadge.dataset.valFor = item.key;
    valBadge.textContent = formatDurationLabel(curMin);
    head.appendChild(lbl);
    head.appendChild(valBadge);
    wrap.appendChild(head);

    const inputsRow = document.createElement('div');
    inputsRow.className = 'pset-dur-inputs';

    const hWrap = document.createElement('div');
    hWrap.className = 'pset-dur-box';
    const hInput = document.createElement('input');
    hInput.type = 'number';
    hInput.id = `pset-${slug}-${item.key}-h`;
    hInput.min = '0';
    hInput.max = String(maxH);
    hInput.step = '1';
    hInput.value = String(h);
    hInput.setAttribute('aria-label', tr(`${item.label}小时`, `${item.labelEn} hours`));
    const hUnit = document.createElement('span');
    hUnit.textContent = tr('小时', 'h');
    hWrap.appendChild(hInput);
    hWrap.appendChild(hUnit);

    const mWrap = document.createElement('div');
    mWrap.className = 'pset-dur-box';
    const mInput = document.createElement('input');
    mInput.type = 'number';
    mInput.id = `pset-${slug}-${item.key}-m`;
    mInput.min = '0';
    mInput.max = '59';
    mInput.step = '1';
    mInput.value = String(m);
    mInput.setAttribute('aria-label', tr(`${item.label}分钟`, `${item.labelEn} minutes`));
    const mUnit = document.createElement('span');
    mUnit.textContent = tr('分钟', 'm');
    mWrap.appendChild(mInput);
    mWrap.appendChild(mUnit);

    const rangeHint = document.createElement('span');
    rangeHint.className = 'pset-dur-range';
    rangeHint.textContent = `${formatDurationLabel(minVal)} – ${formatDurationLabel(maxVal)}`;

    inputsRow.appendChild(hWrap);
    inputsRow.appendChild(mWrap);
    inputsRow.appendChild(rangeHint);
    wrap.appendChild(inputsRow);

    let liveInputTimer = 0;

    const commitDuration = (normalizeInputs) => {
      clearTimeout(liveInputTimer);
      const rawH = Math.max(0, Math.min(maxH, Math.floor(Number(hInput.value) || 0)));
      const rawM = Math.max(0, Math.min(59, Math.floor(Number(mInput.value) || 0)));
      const total = Math.max(minVal, Math.min(maxVal, rawH * 60 + rawM));
      if (normalizeInputs) {
        hInput.value = String(Math.floor(total / 60));
        mInput.value = String(total % 60);
      }
      valBadge.textContent = formatDurationLabel(total);
      if (Viewer) Viewer.updatePluginConfig(slug, { [item.key]: total }, 'host');
    };

    const scheduleLiveDuration = () => {
      clearTimeout(liveInputTimer);
      liveInputTimer = setTimeout(() => {
        const hRaw = hInput.value.trim();
        const mRaw = mInput.value.trim();
        if (!/^\d+$/.test(hRaw) || !/^\d+$/.test(mRaw)) return;
        const hNum = Number(hRaw);
        const mNum = Number(mRaw);
        if (!Number.isFinite(hNum) || !Number.isFinite(mNum) || hNum < 0 || mNum < 0) return;
        if (hNum === 0 && mNum === 0) return;
        commitDuration(false);
      }, 160);
    };

    const normalizeOnBlur = () => {
      clearTimeout(liveInputTimer);
      const hRaw = hInput.value.trim();
      const mRaw = mInput.value.trim();
      if (!/^\d+$/.test(hRaw) || !/^\d+$/.test(mRaw) || (Number(hRaw) === 0 && Number(mRaw) === 0)) {
        commitDuration(true);
      }
    };

    hInput.addEventListener('input', scheduleLiveDuration);
    mInput.addEventListener('input', scheduleLiveDuration);
    hInput.addEventListener('change', () => commitDuration(true));
    mInput.addEventListener('change', () => commitDuration(true));
    hInput.addEventListener('blur', normalizeOnBlur);
    mInput.addEventListener('blur', normalizeOnBlur);

    if (Array.isArray(item.presets) && item.presets.length) {
      const presetRow = document.createElement('div');
      presetRow.className = 'pset-presets';
      for (const pv of item.presets) {
        const pb = document.createElement('button');
        pb.type = 'button';
        pb.className = 'pset-preset-btn' + (pv === curMin ? ' active' : '');
        pb.dataset.presetFor = item.key;
        pb.dataset.presetVal = String(pv);
        pb.setAttribute('aria-pressed', pv === curMin ? 'true' : 'false');
        pb.textContent = formatPresetChip(pv);
        pb.addEventListener('click', () => {
          if (Viewer) Viewer.updatePluginConfig(slug, { [item.key]: pv }, 'host');
        });
        presetRow.appendChild(pb);
      }
      wrap.appendChild(presetRow);
    }

    return wrap;
  }

  function renderSchemaField(slug, item, config) {
    const val = config[item.key];
    const inputId = `pset-${slug}-${item.key}`;

    if (item.type === 'number' && item.widget === 'duration') {
      return renderDurationControl(slug, item, val);
    }

    const row = document.createElement('div');
    row.className = 'pset-field';

    if (item.type === 'boolean') {
      const label = document.createElement('label');
      label.className = 'pset-toggle-row';
      label.htmlFor = inputId;
      const span = document.createElement('span');
      span.textContent = tr(item.label, item.labelEn);
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.id = inputId;
      cb.checked = Boolean(val);
      cb.addEventListener('change', () => {
        if (Viewer) Viewer.updatePluginConfig(slug, { [item.key]: cb.checked }, 'host');
      });
      label.appendChild(span);
      label.appendChild(cb);
      row.appendChild(label);
      return row;
    }

    if (item.type === 'select') {
      const head = document.createElement('div');
      head.className = 'pset-field-head';
      const lbl = document.createElement('label');
      lbl.htmlFor = inputId;
      lbl.textContent = tr(item.label, item.labelEn);
      head.appendChild(lbl);
      row.appendChild(head);

      const opts = item.options || [];
      if (opts.length <= 4) {
        const seg = document.createElement('div');
        seg.className = 'pset-segmented';
        seg.id = inputId;
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', tr(item.label, item.labelEn));
        for (const opt of opts) {
          const b = document.createElement('button');
          b.type = 'button';
          const active = opt.value === val;
          b.className = 'pset-seg-btn' + (active ? ' active' : '');
          b.dataset.segFor = item.key;
          b.dataset.segVal = opt.value;
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
          b.textContent = tr(opt.label, opt.labelEn);
          b.addEventListener('click', () => {
            if (Viewer) Viewer.updatePluginConfig(slug, { [item.key]: opt.value }, 'host');
          });
          seg.appendChild(b);
        }
        row.appendChild(seg);
      } else {
        const sel = document.createElement('select');
        sel.id = inputId;
        sel.className = 'pset-select';
        for (const opt of opts) {
          const o = document.createElement('option');
          o.value = opt.value;
          o.textContent = tr(opt.label, opt.labelEn);
          if (opt.value === val) o.selected = true;
          sel.appendChild(o);
        }
        sel.addEventListener('change', () => {
          if (Viewer) Viewer.updatePluginConfig(slug, { [item.key]: sel.value }, 'host');
        });
        row.appendChild(sel);
      }
      return row;
    }

    if (item.type === 'color') {
      const label = document.createElement('label');
      label.className = 'pset-color-row';
      label.htmlFor = inputId;
      const span = document.createElement('span');
      span.textContent = tr(item.label, item.labelEn);
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.id = inputId;
      inp.value = (Schema && Schema.normalizeHexColor(val)) || '#B45309';
      inp.addEventListener('input', () => {
        if (Viewer) Viewer.updatePluginConfig(slug, { [item.key]: inp.value }, 'host');
      });
      label.appendChild(span);
      label.appendChild(inp);
      row.appendChild(label);
      return row;
    }

    if (item.type === 'number') {
      const head = document.createElement('div');
      head.className = 'pset-field-head';
      const lbl = document.createElement('label');
      lbl.htmlFor = inputId;
      lbl.textContent = tr(item.label, item.labelEn);
      const valSpan = document.createElement('span');
      valSpan.className = 'pset-val tabular';
      valSpan.dataset.valFor = item.key;
      valSpan.textContent = formatNumberSettingValue(item, val);
      head.appendChild(lbl);
      head.appendChild(valSpan);
      row.appendChild(head);

      const range = document.createElement('input');
      range.type = 'range';
      range.id = inputId;
      range.className = 'pset-range';
      range.min = String(item.min);
      range.max = String(item.max);
      range.step = String(item.step || 1);
      range.value = String(val);
      range.addEventListener('input', () => {
        const num = Number(range.value);
        valSpan.textContent = formatNumberSettingValue(item, num);
        if (Viewer) Viewer.updatePluginConfig(slug, { [item.key]: num }, 'host');
      });
      row.appendChild(range);
      return row;
    }

    return row;
  }

  function openSettingsPopover(slug, opts) {
    const plugin = findPlugin(slug);
    const session = Viewer ? Viewer.getSession(slug) : null;
    const pop = document.getElementById('plugins-settings-popover');
    if (!plugin || !session || !pop) return;

    const prevScroll = (opts && opts.preserveScroll && openSettingsSlug === slug) ? pop.scrollTop : 0;
    const prevFoldOpen = {};
    if (openSettingsSlug === slug) {
      pop.querySelectorAll('details[data-fold-id]').forEach((d) => {
        prevFoldOpen[d.dataset.foldId] = d.open;
      });
    }

    openSettingsSlug = slug;
    const config = session.config || {};
    const schema = Array.isArray(plugin.settingsSchema) ? plugin.settingsSchema : [];
    renderedPopoverSignature = computeVisibleKeysSignature(plugin, config);

    pop.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'pset-head';
    head.innerHTML = `
      <div>
        <h3 data-no-i18n>${escapeHtml(pluginTitle(plugin))}</h3>
        <span class="pset-sub">${escapeHtml(tr('体验设置', 'Settings'))}</span>
      </div>
      <div class="pset-head-actions">
        <button type="button" class="pset-reset-btn" id="btn-pset-reset">${escapeHtml(tr('恢复默认', 'Reset'))}</button>
        <button type="button" class="pset-close-btn" id="btn-pset-close" aria-label="${escapeHtml(tr('关闭设置', 'Close settings'))}">×</button>
      </div>
    `;
    pop.appendChild(head);

    const body = document.createElement('div');
    body.className = 'pset-body';

    const mainItems = [];
    const appearItems = [];
    for (const item of schema) {
      const visible = Schema ? Schema.evaluateVisibleWhen(item, config) : true;
      if (!visible) continue;
      if (item.group === 'appearance') appearItems.push(item);
      else mainItems.push(item);
    }

    for (const item of mainItems) {
      body.appendChild(renderSchemaField(slug, item, config));
    }

    if (appearItems.length > 0) {
      const det = document.createElement('details');
      det.className = 'pset-fold';
      det.dataset.foldId = 'appearance';
      if (prevFoldOpen.appearance) det.open = true;
      const sum = document.createElement('summary');
      sum.textContent = tr('外观', 'Appearance');
      det.appendChild(sum);
      const inner = document.createElement('div');
      inner.className = 'pset-fold-body';
      for (const item of appearItems) {
        inner.appendChild(renderSchemaField(slug, item, config));
      }
      det.appendChild(inner);
      body.appendChild(det);
    }

    // Friendly "Features used" fold (NO raw permission slugs in player view; developer details nested inside!)
    const permsFold = document.createElement('details');
    permsFold.className = 'pset-fold';
    permsFold.dataset.foldId = 'perms';
    if (prevFoldOpen.perms) permsFold.open = true;
    const permsSum = document.createElement('summary');
    permsSum.textContent = tr('使用哪些功能', 'Features used');
    permsFold.appendChild(permsSum);

    const permUl = document.createElement('ul');
    permUl.className = 'pset-perm-list';
    for (const p of (plugin.permissions || [])) {
      const m = Viewer && Viewer.PERMISSION_META[p];
      const li = document.createElement('li');
      li.textContent = m ? tr(m.zh, m.en) : tr('尚未支持的功能', 'Unsupported feature');
      permUl.appendChild(li);
    }
    permsFold.appendChild(permUl);

    const devFold = document.createElement('details');
    devFold.className = 'pset-dev-fold';
    devFold.dataset.foldId = 'dev';
    if (prevFoldOpen.dev) devFold.open = true;
    const devSum = document.createElement('summary');
    devSum.textContent = tr('开发信息', 'Developer details');
    devFold.appendChild(devSum);
    const devInfo = document.createElement('div');
    devInfo.className = 'pset-dev-info';
    devInfo.innerHTML = `
      <div><span>ID:</span> <code>${escapeHtml(plugin.id)}</code> · <code>v${escapeHtml(plugin.version)}</code></div>
      <div><span>${escapeHtml(tr('作者', 'Author'))}:</span> ${escapeHtml(plugin.author)}</div>
      <div><span>${escapeHtml(tr('权限', 'Permissions'))}:</span> <code>${escapeHtml((plugin.permissions || []).join(', '))}</code></div>
    `;
    devFold.appendChild(devInfo);
    permsFold.appendChild(devFold);
    body.appendChild(permsFold);

    pop.appendChild(body);
    pop.hidden = false;
    if (prevScroll) pop.scrollTop = prevScroll;

    head.querySelector('#btn-pset-close').addEventListener('click', closeSettingsPopover);
    head.querySelector('#btn-pset-reset').addEventListener('click', () => {
      if (Viewer) Viewer.resetPluginConfig(slug);
    });

    renderDock();
  }

  // --- Plugin Spec Modal (Structured Bilingual Player Guide + Developer Docs, R10) ---
  function renderSpecModalContent() {
    const titleEl = document.getElementById('pspec-modal-title');
    const subEl = document.getElementById('pspec-modal-sub');
    const pPane = document.getElementById('pspec-pane-player');
    const dPane = document.getElementById('pspec-pane-developer');
    const modal = document.getElementById('plugin-spec-modal');

    if (titleEl) titleEl.textContent = tr('插件说明', 'Plugin Guide');
    if (subEl) subEl.textContent = tr('了解如何体验插件、隐私边界与开发者接入方式', 'How to try plugins, privacy boundaries, and developer integration');

    if (modal) {
      const tabsWrap = modal.querySelector('.pspec-tabs');
      if (tabsWrap) tabsWrap.setAttribute('aria-label', tr('插件说明标签页', 'Plugin guide tabs'));
      const pTab = modal.querySelector('[data-spec-tab="player"]');
      const dTab = modal.querySelector('[data-spec-tab="developer"]');
      if (pTab) pTab.textContent = tr('玩家指南', 'For Players');
      if (dTab) dTab.textContent = tr('开发者文档', 'For Developers');
    }

    if (pPane) {
      pPane.setAttribute('data-no-i18n', '');
      if (isEn()) {
        pPane.innerHTML = `
          <h4>Try plugins in 3 steps</h4>
          <ol class="pspec-list">
            <li><strong>Pick plugins:</strong> Click "All Plugins" at the top-right of the cat stage, select any plugins you want, and confirm.</li>
            <li><strong>Drag onto KuroCat:</strong> Selected plugin cards float beside the cat. Drag any card onto the cat (or click / press Enter) to activate it live — multiple plugins can run together.</li>
            <li><strong>Keep or remove anytime:</strong> The bottom dock tracks how many plugins are active. Uncheck to unload immediately, open settings to customize, or download the package.</li>
          </ol>
          <h4>Privacy &amp; browser limits</h4>
          <ul class="pspec-list">
            <li>The host only sends necessary interaction signals such as typing rhythm, pointer-over-cat state, or whether a password field is focused — <strong>it never sends your typed text</strong>.</li>
            <li>Online previews run in an isolated frame. Plugins that need to inspect which desktop app you are currently using (such as App-Aware Auto Skin) cannot access OS app info inside web browsers and are clearly marked Desktop Only.</li>
          </ul>
        `;
      } else {
        pPane.innerHTML = `
          <h4>三步体验插件</h4>
          <ol class="pspec-list">
            <li><strong>挑选插件：</strong>点击小猫舞台右上角「展开全部插件」，从卡片中多选你喜欢的插件并确认。</li>
            <li><strong>拖到小猫身上：</strong>选好的插件卡片会悬浮在小猫两侧，直接拖拽任意卡片到小猫身上（或轻点卡片）即可实时生效，多个插件可同时叠加。</li>
            <li><strong>随时保留或取消：</strong>底部栏记录当前已装上的插件数量，取消勾选即可立刻卸下，点设置图标可调整参数，点下载图标可保存插件包。</li>
          </ol>
          <h4>隐私与网页端限制</h4>
          <ul class="pspec-list">
            <li>宿主仅向插件发送打字节奏、鼠标悬停位置、密码框是否正在使用等必要信号，<strong>不发送你的具体输入内容</strong>。</li>
            <li>网页预览在隔离环境中运行；需要识别你电脑当前正在使用的桌面应用等能力的插件（例如「前台应用自动换装」），网页浏览器无法获取相关信息，因此会在舞台旁清楚提示「仅桌面端」。</li>
          </ul>
        `;
      }
    }

    if (dPane) {
      dPane.setAttribute('data-no-i18n', '');
      if (isEn()) {
        dPane.innerHTML = `
          <h4>.kuroplugin v1 Package Structure</h4>
          <p>Each community plugin lives in <code>community-plugins/&lt;slug&gt;/</code> with <code>manifest.json</code>, <code>plugin.html</code> (required when <code>webPreview.supported</code> is true), and optional <code>preview.png</code> / <code>README.md</code>.</p>
          <h4>Sandbox Isolation &amp; Permission Whitelist</h4>
          <ul class="pspec-list">
            <li>Web previews mount inside <code>&lt;iframe sandbox="allow-scripts"&gt;</code> (no <code>allow-same-origin</code>) with a host-injected strict CSP (<code>default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'</code>) and stripped <code>meta refresh</code> / <code>base</code> tags. Community submissions still undergo code review.</li>
            <li>Allowed permissions: <code>events:typing-rhythm</code>, <code>events:hover</code>, <code>events:password-state</code>, <code>events:capslock</code>, <code>events:skin-swap</code>, <code>overlay:render</code>, <code>cat:visual-state</code>. Web-previewable plugins must declare <code>overlay:render</code>.</li>
            <li>SDK v1.1 exposes <code>onInit</code>, <code>onConfigChange</code>, <code>onStateSync</code>, <code>onLocaleChange</code>, <code>onEvent</code>, <code>patchConfig</code>, <code>sendCommand</code>, <code>setCatState</code>, <code>requestResize</code>, and <code>toast</code>.</li>
          </ul>
          <div class="pspec-dev-links">
            <a class="btn btn-secondary btn-sm" href="./community-plugins/README.md" target="_blank" rel="noopener">Read Full Developer Docs (README.md)</a>
            <button type="button" class="btn btn-primary btn-sm" id="btn-spec-open-submit">Open Package Builder</button>
          </div>
        `;
      } else {
        dPane.innerHTML = `
          <h4>.kuroplugin v1 目录与协议</h4>
          <p>每款社区插件位于 <code>community-plugins/&lt;slug&gt;/</code>，包含 <code>manifest.json</code>、<code>plugin.html</code>（支持网页预览时必填）以及可选的 <code>preview.png</code> / <code>README.md</code>。</p>
          <h4>运行隔离与权限白名单</h4>
          <ul class="pspec-list">
            <li>网页预览采用 <code>&lt;iframe sandbox="allow-scripts"&gt;</code>（不授予 <code>allow-same-origin</code>），宿主壳最先注入严格 CSP（<code>default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'</code>）并剥离 <code>meta refresh</code> / <code>base</code>。社区投稿仍需代码审查。</li>
            <li>允许声明的最小权限：<code>events:typing-rhythm</code>、<code>events:hover</code>、<code>events:password-state</code>、<code>events:capslock</code>、<code>events:skin-swap</code>、<code>overlay:render</code>、<code>cat:visual-state</code>；支持网页预览的插件必须声明 <code>overlay:render</code>。</li>
            <li>SDK v1.1 提供 <code>onInit</code>、<code>onConfigChange</code>、<code>onStateSync</code>、<code>onLocaleChange</code>、<code>onEvent</code>、<code>patchConfig</code>、<code>sendCommand</code>、<code>setCatState</code>、<code>requestResize</code> 与 <code>toast</code>。</li>
          </ul>
          <div class="pspec-dev-links">
            <a class="btn btn-secondary btn-sm" href="./community-plugins/README.md" target="_blank" rel="noopener">查看完整开发文档 (README.md)</a>
            <button type="button" class="btn btn-primary btn-sm" id="btn-spec-open-submit">打开制作插件包</button>
          </div>
        `;
      }
      const btn = dPane.querySelector('#btn-spec-open-submit');
      if (btn) {
        btn.addEventListener('click', () => {
          closeSpecModal();
          openPluginSubmitModal(document.getElementById('btn-open-plugin-spec'));
        });
      }
    }
  }

  function openSpecModal(openerEl) {
    const modal = document.getElementById('plugin-spec-modal');
    if (!modal) return;
    renderSpecModalContent();
    lastSpecOpener = openerEl || document.activeElement;
    modal.hidden = false;
    setBackgroundInert(true);
    const closeBtn = document.getElementById('btn-close-plugin-spec');
    if (closeBtn) closeBtn.focus();
  }

  function closeSpecModal() {
    const modal = document.getElementById('plugin-spec-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    setBackgroundInert(false);
    const catOverlay = document.getElementById('plugins-catalog-overlay');
    if (catOverlay && !catOverlay.hidden) {
      setCatalogBackdropInert(true);
    }
    if (lastSpecOpener && typeof lastSpecOpener.focus === 'function') {
      try { lastSpecOpener.focus(); } catch (_) {}
    }
    lastSpecOpener = null;
  }

  // --- Validated Plugin Submission Packager Modal (Shared plugin-schema.js!) ---
  function buildSubmitManifestDraft() {
    const rawSlug = (document.getElementById('psub-slug').value || '').trim().toLowerCase();
    const name = (document.getElementById('psub-name').value || '').trim();
    const nameEn = (document.getElementById('psub-name-en').value || '').trim();
    const author = (document.getElementById('psub-author').value || '').trim();
    const authorUrl = (document.getElementById('psub-author-url').value || '').trim();
    const category = document.getElementById('psub-category').value || 'productivity';
    const desc = (document.getElementById('psub-desc').value || '').trim();
    const descEn = (document.getElementById('psub-desc-en').value || '').trim();

    const tagsRaw = (document.getElementById('psub-tags').value || '').trim();
    const tags = tagsRaw
      ? tagsRaw.split(/[\s,，、#]+/).map((s) => s.trim()).filter(Boolean)
      : [];
    const tagsEnRaw = (document.getElementById('psub-tags-en').value || '').trim();
    const tagsEn = tagsEnRaw
      ? tagsEnRaw.split(/[\s,，、#]+/).map((s) => s.trim()).filter(Boolean)
      : undefined;

    // Never silently inject overlay:render when 0 permissions checked (P1-14)!
    const permInputs = document.querySelectorAll('#psub-perms-grid input[type="checkbox"]:checked');
    const permissions = Array.from(permInputs).map((el) => el.value);

    const interactiveOverlay = Boolean(document.getElementById('psub-interactive-overlay').checked);
    const supportsWeb = Boolean(document.getElementById('psub-web-supported').checked);

    const webPreview = supportsWeb
      ? { supported: true }
      : {
          supported: false,
          reason: (document.getElementById('psub-unavail-reason').value || '').trim(),
          reasonEn: (document.getElementById('psub-unavail-reason-en').value || '').trim(),
          requiredNativeCapabilities: (document.getElementById('psub-native-caps').value || '')
            .split(/[\s,，]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        };

    const manifest = {
      formatVersion: 1,
      id: rawSlug,
      name,
      nameEn,
      version: '1.0.0',
      author,
      authorUrl,
      category,
      description: desc,
      descriptionEn: descEn,
      tags,
      permissions,
      interactiveOverlay,
      defaultConfig: {
        accentColor: '#B45309'
      },
      settingsSchema: [
        {
          key: 'accentColor',
          type: 'color',
          label: '主题强调色',
          labelEn: 'Accent Color'
        }
      ],
      webPreview,
      entry: 'plugin.html',
      createdAt: new Date().toISOString().slice(0, 10)
    };
    if (tagsEn && tagsEn.length) manifest.tagsEn = tagsEn;
    return manifest;
  }

  function validateSubmitDraft() {
    const manifest = buildSubmitManifestDraft();
    const htmlEditor = document.getElementById('psub-html-code');
    const html = htmlEditor ? htmlEditor.value : '';
    const errors = [];

    let normalized = manifest;
    if (Schema) {
      const mRes = Schema.validateManifestObject(manifest, manifest.id || undefined, 'plugin');
      for (const e of mRes.errors) errors.push(e);
      if (mRes.normalized) normalized = mRes.normalized;
      if (manifest.webPreview.supported !== false || html.trim()) {
        Schema.validatePluginHtmlContent(html, 'plugin', errors);
      }
    }
    return { valid: errors.length === 0, errors, manifest, normalized, html };
  }

  function localizeValidationError(msg) {
    const s = String(msg || '');
    if (!isEn()) return s;
    const map = [
      ['id 仅支持小写字母、数字和连字符（2–49 字符）', 'Plugin ID must be 2–49 lowercase letters, digits, or hyphens.'],
      ['name 必填且不超过 40 字', 'Chinese name is required (max 40 chars).'],
      ['nameEn 必填且不超过 60 字符', 'English name is required (max 60 chars).'],
      ['author 必填且不超过 40 字', 'Author name is required (max 40 chars).'],
      ['authorUrl 必须是 http(s):// 开头的链接或空字符串', 'Website URL must start with http(s):// or be empty.'],
      ['description 必填且不超过 180 字', 'Chinese description is required (max 180 chars).'],
      ['descriptionEn 必填且不超过 220 字符', 'English description is required (max 220 chars).'],
      ['tags 需包含 1–6 个非空字符串标签', 'Provide 1–6 Chinese tags.'],
      ['permissions 必须是非空权限数组', 'Select at least 1 feature permission.'],
      ['支持网页预览的插件必须声明 overlay:render 权限', 'Web-previewable plugins must enable "Show a widget beside the cat" (overlay:render).'],
      ['interactiveOverlay 为 true 时必须声明 overlay:render 权限', 'Interactive overlays must enable "Show a widget beside the cat" (overlay:render).'],
      ['当 webPreview.supported 为 false 时，必须提供非空中文 reason（≤ 260 字）', 'Provide a Chinese reason explaining why web preview is unavailable (max 260 chars).'],
      ['当 webPreview.supported 为 false 时，必须提供非空英文 reasonEn（≤ 320 字符）', 'Provide an English reason explaining why web preview is unavailable (max 320 chars).'],
      ['当 webPreview.supported 为 false 时，必须提供 1–10 项 requiredNativeCapabilities', 'Provide 1–10 valid desktop native capabilities.'],
      ['内容不能为空', 'Plugin entry HTML cannot be empty.'],
      ['超过 256 KB 上限', 'Plugin entry HTML exceeds the 256 KB limit.'],
      ['静态安全检查未通过', 'Static security lint failed for plugin.html.']
    ];
    for (const [needle, enText] of map) {
      if (s.includes(needle)) return enText;
    }
    if (s.includes('未知的桌面原生能力')) return 'Contains an unknown desktop native capability.';
    if (s.includes('超过 16 字')) return 'A tag exceeds the 16-character limit.';
    if (s.includes('超过 24 字符')) return 'An English tag exceeds the 24-character limit.';
    return s;
  }

  function updatePluginSubmitPreview() {
    const res = validateSubmitDraft();
    const pathEl = document.getElementById('psub-target-path');
    const preEl = document.getElementById('psub-manifest-preview');
    const extraEl = document.getElementById('psub-unavail-extra');
    const errBox = document.getElementById('psub-errors');

    if (pathEl) pathEl.textContent = `community-plugins/${res.manifest.id || 'my-kuro-plugin'}/`;
    if (preEl) preEl.textContent = JSON.stringify(res.manifest, null, 2);
    if (extraEl) extraEl.hidden = res.manifest.webPreview.supported !== false;

    if (errBox) {
      if (res.errors.length > 0) {
        errBox.hidden = false;
        errBox.innerHTML = `
          <strong>${escapeHtml(tr(`请先修正以下 ${res.errors.length} 项校验问题：`, `Please fix ${res.errors.length} validation issue(s):`))}</strong>
          <ul>${res.errors.slice(0, 6).map((err) => `<li>${escapeHtml(localizeValidationError(err))}</li>`).join('')}</ul>
        `;
      } else {
        errBox.hidden = true;
        errBox.innerHTML = '';
      }
    }
  }

  function openPluginSubmitModal(openerEl) {
    const modal = document.getElementById('plugin-submit-modal');
    if (!modal) return;
    lastSubmitOpener = openerEl || document.activeElement;
    // Populate friendly valid starter defaults if empty so first-time author sees valid structure
    const defaults = {
      'psub-slug': 'my-kuro-plugin',
      'psub-name': '专注节拍小胶囊',
      'psub-name-en': 'Focus Rhythm Pill',
      'psub-author': '社区创作者',
      'psub-desc': '随打字节拍在小猫角落显示柔和状态胶囊。',
      'psub-desc-en': 'Shows a gentle status pill beside KuroCat synced to your typing rhythm.',
      'psub-tags': '效率 极简',
      'psub-tags-en': 'Focus, Minimal'
    };
    for (const [id, val] of Object.entries(defaults)) {
      const el = document.getElementById(id);
      if (el && !el.value.trim()) el.value = val;
    }
    const htmlEditor = document.getElementById('psub-html-code');
    if (htmlEditor && !htmlEditor.value.trim()) {
      htmlEditor.value = customPluginHtml || STARTER_PLUGIN_HTML;
    }
    updatePluginSubmitPreview();
    modal.hidden = false;
    setBackgroundInert(true);
    const closeBtn = document.getElementById('btn-close-plugin-submit');
    if (closeBtn) closeBtn.focus();
  }

  function closePluginSubmitModal() {
    const modal = document.getElementById('plugin-submit-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    setBackgroundInert(false);
    const catOverlay = document.getElementById('plugins-catalog-overlay');
    if (catOverlay && !catOverlay.hidden) {
      setCatalogBackdropInert(true);
    }
    if (lastSubmitOpener && typeof lastSubmitOpener.focus === 'function') {
      try { lastSubmitOpener.focus(); } catch (_) {}
    }
    lastSubmitOpener = null;
  }

  // --- Localized Static Labels & A11y Attributes inside Plugins View (R10) ---
  function syncStaticLabels() {
    const expandLbl = document.getElementById('btn-expand-all-plugins-label');
    if (expandLbl) expandLbl.textContent = tr('展开全部插件', 'All Plugins');

    const catTitle = document.getElementById('pcatalog-title');
    if (catTitle) catTitle.textContent = tr('全部插件', 'All Plugins');

    const searchInp = document.getElementById('plugins-search-input');
    if (searchInp) {
      searchInp.placeholder = tr('搜索插件…', 'Search plugins…');
      searchInp.setAttribute('aria-label', tr('搜索插件', 'Search plugins'));
    }

    const specBtn = document.getElementById('btn-open-plugin-spec');
    if (specBtn) specBtn.textContent = tr('插件说明', 'Plugin Guide');

    const subBtn = document.getElementById('btn-plugins-submit');
    if (subBtn) subBtn.textContent = tr('制作插件包', 'Create Package');

    const cancelBtn = document.getElementById('btn-catalog-cancel');
    if (cancelBtn) cancelBtn.textContent = tr('取消', 'Cancel');

    const confirmBtn = document.getElementById('btn-catalog-confirm');
    if (confirmBtn) confirmBtn.textContent = tr('确认', 'Confirm');

    const pwLabel = document.getElementById('pstage-pw-label');
    if (pwLabel) pwLabel.textContent = tr('试着输入一段示例，不要使用真实密码', 'Try typing a sample phrase — do not use a real password');

    const pwInput = document.getElementById('pstage-password-input');
    if (pwInput) pwInput.placeholder = tr('点击或输入示例密码…', 'Focus or type a sample…');

    const pwClear = document.getElementById('btn-pstage-pw-clear');
    if (pwClear) {
      pwClear.textContent = tr('清空', 'Clear');
      pwClear.setAttribute('aria-label', tr('清空示例输入', 'Clear sample input'));
    }

    const skinBar = document.getElementById('pstage-skin-bar');
    if (skinBar) {
      skinBar.setAttribute('aria-label', tr('切换猫咪皮肤', 'Switch cat skin'));
      const names = {
        black: tr('经典小黑猫', 'Classic Black'),
        siamese: tr('挖煤暹罗猫', 'Siamese'),
        shorthair: tr('美短银虎斑', 'Silver Tabby'),
        orangeWhite: tr('橘白猫', 'Orange Tabby')
      };
      skinBar.querySelectorAll('[data-stage-skin]').forEach((b) => {
        if (names[b.dataset.stageSkin]) b.textContent = names[b.dataset.stageSkin];
      });
    }

    const replayBtn = document.getElementById('btn-pstage-replay-swap');
    if (replayBtn) {
      replayBtn.title = tr('重播换肤演出', 'Replay skin swap');
      replayBtn.setAttribute('aria-label', tr('重播换肤演出', 'Replay skin swap'));
    }

    const stageCanvas = document.getElementById('plugins-stage-canvas');
    if (stageCanvas) stageCanvas.setAttribute('aria-label', tr('KuroCat 实时互动小黑猫画布', 'KuroCat interactive live cat canvas'));

    const dockEl = document.getElementById('plugins-dock');
    if (dockEl) dockEl.setAttribute('aria-label', tr('已安装插件管理栏', 'Installed plugins dock'));

    const popEl = document.getElementById('plugins-settings-popover');
    if (popEl) popEl.setAttribute('aria-label', tr('插件体验设置', 'Plugin settings'));

    renderSpecModalContent();
    const submitModal = document.getElementById('plugin-submit-modal');
    if (submitModal && !submitModal.hidden) updatePluginSubmitPreview();
  }

  // Idempotently restore all checked web plugins when returning from another route (#plaza -> #plugins, R2)
  async function restoreCheckedPluginsOnEnter(myEpoch) {
    if (activeCheckedSlugs.size === 0 || !Viewer) return;
    if (loadStatus !== 'success') {
      await loadPluginsData();
    }
    if (myEpoch !== routeEpoch) return;
    const pluginsView = document.getElementById('plugins-view');
    if (!pluginsView || pluginsView.hidden) return;

    for (const slug of Array.from(activeCheckedSlugs)) {
      const plugin = findPlugin(slug);
      if (!plugin || !supportsWebPreview(plugin)) continue;
      const st = Viewer.getSessionStatus ? Viewer.getSessionStatus(slug) : 'none';
      if (st !== 'live' && st !== 'loading') {
        Viewer.mountPlugin(plugin);
      }
    }
    renderSideCards();
    renderDock();
    syncContextualBars();
  }

  // --- Deep-Link Handling (Single Router Path + routeEpoch Guard) ---
  async function applyDeepLinkSlug(slug, myEpoch) {
    if (!slug) return;
    if (loadStatus !== 'success') {
      await loadPluginsData();
    }
    if (myEpoch !== routeEpoch) return;
    const pluginsView = document.getElementById('plugins-view');
    if (!pluginsView || pluginsView.hidden) return;

    const matched = findPlugin(slug);
    if (!matched) {
      // Unknown slug: cleanly clear old active sessions and show friendly not-found notice (P1-13 / R2)
      if (Viewer) Viewer.unmountAllPlugins();
      activeCheckedSlugs.clear();
      dockSlugs = [];
      noticeState = { type: 'not-found', slug };
      renderSideCards();
      renderDock();
      renderNoticeCard();
      syncContextualBars();
      return;
    }

    await restoreCheckedPluginsOnEnter(myEpoch);
    if (myEpoch !== routeEpoch) return;
    const st = Viewer && Viewer.getSessionStatus ? Viewer.getSessionStatus(matched.slug) : 'none';
    if (st !== 'live' && st !== 'loading') {
      activatePluginOnCat(matched);
    } else {
      if (!stagedSlugs.includes(matched.slug)) stagedSlugs.push(matched.slug);
      renderSideCards();
      renderDock();
    }
  }

  // --- Event Wiring ---
  function initEvents() {
    const expandBtn = document.getElementById('btn-expand-all-plugins');
    if (expandBtn) expandBtn.addEventListener('click', () => openCatalogOverlay(expandBtn));

    const closeCatalogBtn = document.getElementById('btn-close-catalog-overlay');
    if (closeCatalogBtn) closeCatalogBtn.addEventListener('click', () => closeCatalogOverlay(true));

    const cancelCatalogBtn = document.getElementById('btn-catalog-cancel');
    if (cancelCatalogBtn) cancelCatalogBtn.addEventListener('click', () => closeCatalogOverlay(true));

    const confirmCatalogBtn = document.getElementById('btn-catalog-confirm');
    if (confirmCatalogBtn) confirmCatalogBtn.addEventListener('click', confirmCatalogSelection);

    const clearCatalogBtn = document.getElementById('btn-catalog-clear');
    if (clearCatalogBtn) {
      clearCatalogBtn.addEventListener('click', () => {
        draftSelectedSlugs.clear();
        renderCatalogGrid();
        updateCatalogSelectionFooter();
      });
    }

    const overlay = document.getElementById('plugins-catalog-overlay');
    if (overlay) {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeCatalogOverlay(true);
      });
    }

    const searchInput = document.getElementById('plugins-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value.trim().toLowerCase();
        renderCatalogGrid();
      });
    }

    // Contextual Skin Switcher (for skin-swap-theater)
    const skinBar = document.getElementById('pstage-skin-bar');
    if (skinBar) {
      skinBar.querySelectorAll('[data-stage-skin]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (Viewer) Viewer.selectStageSkin(btn.dataset.stageSkin);
        });
      });
    }
    const replaySwapBtn = document.getElementById('btn-pstage-replay-swap');
    if (replaySwapBtn) {
      replaySwapBtn.addEventListener('click', () => {
        if (Viewer) Viewer.selectStageSkin(Viewer.getActiveSkinId(), { replay: true });
      });
    }

    // Host-Native Password Experience Box (for paw-cover-privacy, P1-07)
    const pwInput = document.getElementById('pstage-password-input');
    const pwClear = document.getElementById('btn-pstage-pw-clear');
    if (pwInput && Viewer) {
      let hadNonEmpty = false;
      pwInput.addEventListener('focus', () => {
        hadNonEmpty = pwInput.value.length > 0;
        Viewer.setPasswordExperienceActive(true);
      });
      pwInput.addEventListener('input', () => {
        const hasVal = pwInput.value.length > 0;
        if (hasVal) {
          hadNonEmpty = true;
          Viewer.setPasswordExperienceActive(true);
        } else if (hadNonEmpty) {
          // User explicitly cleared all text -> return paws smoothly to keyboard
          hadNonEmpty = false;
          Viewer.setPasswordExperienceActive(false);
        }
      });
      pwInput.addEventListener('blur', () => {
        hadNonEmpty = pwInput.value.length > 0;
        Viewer.setPasswordExperienceActive(false);
      });
    }
    if (pwClear && pwInput && Viewer) {
      pwClear.addEventListener('click', () => {
        pwInput.value = '';
        Viewer.setPasswordExperienceActive(false);
        pwInput.blur();
      });
    }

    // Inline CapsLock Keycap Fallback (ONLY for caps-lock-indicator, P1-08)
    const capsBtn = document.getElementById('btn-pstage-caps-toggle');
    if (capsBtn && Viewer) {
      capsBtn.addEventListener('click', () => {
        const isOn = Viewer.getEffectiveCapsState() === 'on';
        Viewer.setCapsDemoState(!isOn);
      });
    }

    // Close settings popover on outside click (composedPath handles synchronous re-renders safely!)
    document.addEventListener('click', (e) => {
      if (!openSettingsSlug) return;
      const pop = document.getElementById('plugins-settings-popover');
      const dock = document.getElementById('plugins-dock');
      const langBtn = document.getElementById('btn-lang-toggle');
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const insidePop = pop && (pop.contains(e.target) || path.includes(pop));
      const insideDock = dock && (dock.contains(e.target) || path.includes(dock));
      const insideLang = langBtn && (langBtn.contains(e.target) || path.includes(langBtn));
      if (pop && !pop.hidden && !insidePop && !insideDock && !insideLang) {
        closeSettingsPopover();
      }
    });

    // Spec Modal
    const openSpecBtn = document.getElementById('btn-open-plugin-spec');
    if (openSpecBtn) openSpecBtn.addEventListener('click', () => openSpecModal(openSpecBtn));
    const closeSpecBtn = document.getElementById('btn-close-plugin-spec');
    if (closeSpecBtn) closeSpecBtn.addEventListener('click', closeSpecModal);
    const specModal = document.getElementById('plugin-spec-modal');
    if (specModal) {
      specModal.addEventListener('click', (e) => {
        if (e.target === specModal) closeSpecModal();
      });
      specModal.querySelectorAll('[data-spec-tab]').forEach((tab) => {
        tab.addEventListener('click', () => {
          const id = tab.dataset.specTab;
          specModal.querySelectorAll('[data-spec-tab]').forEach((t) => {
            const act = t.dataset.specTab === id;
            t.classList.toggle('active', act);
            t.setAttribute('aria-selected', act ? 'true' : 'false');
          });
          const pPane = document.getElementById('pspec-pane-player');
          const dPane = document.getElementById('pspec-pane-developer');
          if (pPane) pPane.hidden = id !== 'player';
          if (dPane) dPane.hidden = id !== 'developer';
        });
      });
    }
    const specOpenSubmit = document.getElementById('btn-spec-open-submit');
    if (specOpenSubmit) {
      specOpenSubmit.addEventListener('click', () => {
        closeSpecModal();
        openPluginSubmitModal(openSpecBtn);
      });
    }

    // Submission Packager Modal
    const openSubmitBtn = document.getElementById('btn-plugins-submit');
    if (openSubmitBtn) openSubmitBtn.addEventListener('click', () => openPluginSubmitModal(openSubmitBtn));
    const closeSubmitBtn = document.getElementById('btn-close-plugin-submit');
    if (closeSubmitBtn) closeSubmitBtn.addEventListener('click', closePluginSubmitModal);
    const submitModal = document.getElementById('plugin-submit-modal');
    if (submitModal) {
      submitModal.addEventListener('click', (e) => {
        if (e.target === submitModal) closePluginSubmitModal();
      });
    }

    [
      'psub-slug', 'psub-name', 'psub-name-en', 'psub-author', 'psub-author-url',
      'psub-category', 'psub-desc', 'psub-desc-en', 'psub-tags', 'psub-tags-en',
      'psub-interactive-overlay', 'psub-web-supported',
      'psub-unavail-reason', 'psub-unavail-reason-en', 'psub-native-caps', 'psub-html-code'
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', updatePluginSubmitPreview);
        el.addEventListener('change', updatePluginSubmitPreview);
      }
    });

    document.querySelectorAll('#psub-perms-grid input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener('change', updatePluginSubmitPreview);
    });

    const uploadHtmlInput = document.getElementById('psub-html-file');
    if (uploadHtmlInput) {
      uploadHtmlInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          customPluginHtml = String(reader.result || '');
          const ta = document.getElementById('psub-html-code');
          if (ta) ta.value = customPluginHtml;
          updatePluginSubmitPreview();
          showToast(tr('已载入 HTML 源码', 'Loaded HTML source'));
        };
        reader.readAsText(file);
        e.target.value = '';
      });
    }

    const guardValid = () => {
      const res = validateSubmitDraft();
      updatePluginSubmitPreview();
      if (!res.valid) {
        showToast(tr(`校验未通过（${res.errors.length} 项错误），请先修正`, `Validation failed (${res.errors.length} errors)`));
        return null;
      }
      return res;
    };

    const dlManifestBtn = document.getElementById('btn-psub-dl-manifest');
    if (dlManifestBtn) {
      dlManifestBtn.addEventListener('click', () => {
        const res = guardValid();
        if (!res) return;
        triggerBlobDownload(
          new Blob([JSON.stringify(res.manifest, null, 2) + '\n'], { type: 'application/json;charset=utf-8' }),
          'manifest.json'
        );
        showToast(tr('已下载 manifest.json', 'Downloaded manifest.json'));
      });
    }

    const dlHtmlBtn = document.getElementById('btn-psub-dl-html');
    if (dlHtmlBtn) {
      dlHtmlBtn.addEventListener('click', () => {
        const res = guardValid();
        if (!res) return;
        triggerBlobDownload(new Blob([res.html], { type: 'text/html;charset=utf-8' }), 'plugin.html');
        showToast(tr('已下载 plugin.html', 'Downloaded plugin.html'));
      });
    }

    const dlBundleBtn = document.getElementById('btn-psub-dl-bundle');
    if (dlBundleBtn) {
      dlBundleBtn.addEventListener('click', () => {
        const res = guardValid();
        if (!res) return;
        const bundle = {
          format: 'kuroplugin',
          formatVersion: 1,
          manifest: res.manifest,
          pluginHtml: res.html,
          files: { 'plugin.html': res.html },
          exportedAt: new Date().toISOString()
        };
        triggerBlobDownload(
          new Blob([JSON.stringify(bundle, null, 2) + '\n'], { type: 'application/json;charset=utf-8' }),
          `${res.manifest.id}.kuroplugin`
        );
        showToast(tr(`已打包下载 ${res.manifest.id}.kuroplugin`, `Packaged ${res.manifest.id}.kuroplugin`));
      });
    }

    // Bind keyboard focus traps on all 3 dialogs (R11)
    bindModalFocusTrap(document.getElementById('plugins-catalog-overlay'));
    bindModalFocusTrap(document.getElementById('plugin-spec-modal'));
    bindModalFocusTrap(document.getElementById('plugin-submit-modal'));

    // Observe cat slot size to guarantee exact 360:320 = 1.125 proportion on all viewports (R7)
    const catSlot = document.getElementById('plugins-cat-slot');
    if (catSlot && typeof ResizeObserver !== 'undefined') {
      stageSlotResizeObserver = new ResizeObserver(() => updateCatStageBoxSize());
      stageSlotResizeObserver.observe(catSlot);
    }
    window.addEventListener('resize', () => {
      updateCatStageBoxSize();
      if (dockSlugs.length === 0) renderDock();
    });

    // Listen to runtime state changes from plugin-viewer.js
    if (Viewer && typeof Viewer.onStateChange === 'function') {
      Viewer.onStateChange(({ reason, slug }) => {
        if (reason === 'sessionError' && slug) {
          const s = Viewer.getSession(slug);
          const p = findPlugin(slug);
          if (s && p) {
            if (openSettingsSlug === slug) closeSettingsPopover();
            noticeState = { type: 'error', plugin: p, slug, errorInfo: s.errorInfo };
            renderNoticeCard();
          }
        }
        if (reason === 'configUpdated' && openSettingsSlug && openSettingsSlug === slug) {
          const p = findPlugin(slug);
          const s = Viewer.getSession(slug);
          if (p && s) {
            const nextSig = computeVisibleKeysSignature(p, s.config || {});
            // Only rebuild popover DOM if visible schema structure changed; otherwise update in place (R4)!
            if (nextSig === renderedPopoverSignature) {
              syncSettingsPopoverValues(slug, p, s.config || {});
            } else {
              openSettingsPopover(slug, { preserveScroll: true });
            }
          }
        }
        if (reason === 'sessionLoading' || reason === 'sessionLive' || reason === 'sessionDisposed' || reason === 'sessionError' || reason === 'skinChanged' || reason === 'capsChanged') {
          renderSideCards();
          renderDock();
          syncContextualBars();
          requestAnimationFrame(updateCatStageBoxSize);
        }
      });
    }

    window.addEventListener('kurocat:langchange', () => {
      syncCounts();
      syncStaticLabels();
      renderCategoryFilters();
      renderCatalogGrid();
      renderSideCards();
      renderDock();
      renderNoticeCard();
      syncContextualBars();
      if (openSettingsSlug) openSettingsPopover(openSettingsSlug, { preserveScroll: true });
    });
  }

  window.KuroPlugins = {
    load: loadPluginsData,
    getCount: () => pluginsData.length,
    getPlayableCount: () => pluginsData.filter((p) => supportsWebPreview(p)).length,
    onEnter(slug) {
      routeEpoch += 1;
      const myEpoch = routeEpoch;
      syncStaticLabels();
      if (Viewer) Viewer.startStage();
      if (loadStatus === 'idle' || loadStatus === 'error') {
        loadPluginsData();
      } else {
        syncCounts();
        renderCategoryFilters();
        renderCatalogGrid();
        renderSideCards();
        renderDock();
        syncContextualBars();
      }
      requestAnimationFrame(updateCatStageBoxSize);
      if (slug) {
        applyDeepLinkSlug(slug, myEpoch);
      } else {
        if (noticeState && noticeState.type === 'not-found') {
          noticeState = null;
          renderNoticeCard();
        }
        restoreCheckedPluginsOnEnter(myEpoch);
      }
    },
    onLeave() {
      routeEpoch += 1;
      if (dragSession) dragSession.cleanup();
      closeSettingsPopover();
      closeCatalogOverlay(false);
      closeSpecModal();
      closePluginSubmitModal();
      noticeState = null;
      renderNoticeCard();
      if (Viewer) Viewer.stopStage();
    },
    openSubmitModal: openPluginSubmitModal,
    handleEscape() {
      const sub = document.getElementById('plugin-submit-modal');
      if (sub && !sub.hidden) {
        closePluginSubmitModal();
        return true;
      }
      const spec = document.getElementById('plugin-spec-modal');
      if (spec && !spec.hidden) {
        closeSpecModal();
        return true;
      }
      const cat = document.getElementById('plugins-catalog-overlay');
      if (cat && !cat.hidden) {
        closeCatalogOverlay(true);
        return true;
      }
      if (openSettingsSlug) {
        closeSettingsPopover();
        return true;
      }
      if (noticeState) {
        noticeState = null;
        renderNoticeCard();
        return true;
      }
      return false;
    }
  };

  initEvents();
  syncStaticLabels();
  loadPluginsData();
})();
