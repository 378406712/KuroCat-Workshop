/* KuroCat Plugin Market — Multi-Plugin Sandboxed Runtime, Live Cat Stage & Canonical Reducer
 * - Zero global simulator triggers; 100% natural interactions
 * - Supports multiple plugins coexisting cleanly on one proportional 2.5D classic black cat stage
 * - Strict immutable PluginSession + AbortController + skinSeq + source/token/protocol enforcement
 * - Clock-anchored Date.now() Pomodoro/Countdown/Stopwatch reducer with persistence
 */
(function () {
  'use strict';

  const Spec = window.KuroSpec;
  const Renderer = window.KuroRenderer;
  const Schema = window.KuroPluginSchema;

  const PROTOCOL_VERSION = 1;
  const LOAD_DEADLINE_MS = 5000;
  const MAX_PAYLOAD_BYTES = 32 * 1024;
  const MAX_MSG_PER_SEC = 120;
  const STORAGE_PREFIX = 'kuro_plugin_state_v1:';

  const CATEGORY_META = {
    productivity: { zh: '效率', en: 'Productivity' },
    fx: { zh: '特效', en: 'FX' },
    visual: { zh: '视觉', en: 'Visual' },
    privacy: { zh: '隐私', en: 'Privacy' },
    stream: { zh: '直播', en: 'Stream' }
  };

  // Friendly player-facing feature labels (no raw technical slugs in normal UI)
  const PERMISSION_META = {
    'events:typing-rhythm': {
      zh: '打字节奏（不发送输入内容）',
      en: 'Typing rhythm (no text sent)',
      descZh: '仅感知敲击节拍与速度，宿主绝不发送具体输入字符。',
      descEn: 'Receives typing cadence and speed only; no typed text is sent.'
    },
    'events:hover': {
      zh: '鼠标靠近小猫',
      en: 'Pointer over the cat',
      descZh: '感知指针是否移到小猫本体区域。',
      descEn: 'Detects when your pointer moves over the cat silhouette.'
    },
    'events:password-state': {
      zh: '密码框是否正在使用',
      en: 'Password field activity',
      descZh: '仅发送密码框是否聚焦的开关信号，不发送输入内容。',
      descEn: 'Sends only a boolean active signal; never sends input content.'
    },
    'events:capslock': {
      zh: '大写锁定状态',
      en: 'Caps Lock status',
      descZh: '感知系统大小写锁定开或关。',
      descEn: 'Reads whether Caps Lock is active.'
    },
    'events:skin-swap': {
      zh: '皮肤切换',
      en: 'Skin changes',
      descZh: '在切换小猫皮肤时触发过渡效果。',
      descEn: 'Reacts when you switch cat skins.'
    },
    'overlay:render': {
      zh: '在小猫旁显示组件',
      en: 'Show a widget beside the cat',
      descZh: '在透明浮层区域绘制计时器、徽章或特效。',
      descEn: 'Renders floating widgets, badges, or effects over the stage.'
    },
    'cat:visual-state': {
      zh: '改变小猫的动作与表情',
      en: 'Cat poses and expressions',
      descZh: '允许调整小猫的半透明度、捂眼动作与情绪反馈。',
      descEn: 'Allows adjusting cat opacity, privacy pose, and mood feedback.'
    }
  };

  const NATIVE_CAP_META = {
    'os:active-window-process': {
      zh: '识别你当前正在使用的桌面应用',
      en: 'Recognize the desktop app you are currently using'
    },
    'os:frontmost-app-bundle-id': {
      zh: '识别前台应用标识',
      en: 'Identify the frontmost desktop app'
    },
    'desktop:auto-skin-switcher': {
      zh: '按桌面应用自动切换小猫装扮',
      en: 'Automatically switch cat appearance by desktop app'
    },
    'desktop:always-on-top': {
      zh: '桌面窗口置顶显示',
      en: 'Keep pet window floating above apps'
    },
    'desktop:global-shortcut': {
      zh: '响应系统全局快捷键',
      en: 'Respond to global desktop shortcuts'
    },
    'desktop:system-tray': {
      zh: '集成桌面状态栏图标',
      en: 'Integrate with the desktop system tray'
    },
    'os:media-session': {
      zh: '读取桌面正在播放的音乐状态',
      en: 'Read desktop media playback status'
    }
  };

  const BUILTIN_SKINS = [
    { id: 'black', zh: '经典小黑猫', en: 'Classic Black' },
    { id: 'siamese', zh: '挖煤暹罗猫', en: 'Siamese' },
    { id: 'shorthair', zh: '美短银虎斑', en: 'Silver Tabby' },
    { id: 'orangeWhite', zh: '橘白猫', en: 'Orange Tabby' }
  ];

  // --- Shared Stage & Runtime State ---
  let stageActive = false;
  let stageRafId = 0;
  let lastStageFrameMs = 0;
  let sdkSourceCache = null;
  let sdkSourcePromise = null;

  const skinCache = new Map();       // skinId -> resolvedSkin
  const skinLoadingPromises = new Map();
  let activeSkinId = 'black';
  let activeResolvedSkin = null;
  let skinSeq = 0;
  let pendingSkinCommit = null;      // { swapRequestId, skinId, resolved, mySkinSeq, fallbackTimer }

  const sessionsBySlug = new Map();  // slug -> PluginSession
  const sessionsById = new Map();    // sessionId -> PluginSession
  const persistedConfigs = new Map();// slug -> config
  const persistedRuntimes = new Map();// slug -> runtime (e.g. pomodoro)
  const stateListeners = new Set();

  let catState = Renderer ? Renderer.createDefaultState() : null;
  let currentOpacity = 1;
  let targetOpacity = 1;
  let opacityTransitionMs = 220;
  let bounceOffset = 0;
  let bounceVel = 0;
  let petHeadHold = 0;
  let petBodyHold = 0;
  let nextBlinkAt = 2.6;
  let blinkElapsed = -1;
  let pointerInsideStage = false;
  let pointerGazeX = 0;
  let pointerGazeY = 0;
  let lastHoverPacket = { catHit: false, zone: 'none', pointerInsideStage: false };

  // Real input states (NO global simulators!)
  let typingTimestamps = [];
  let typingBeatSeq = 0;
  let typingHandParity = 0;
  let lastTapMs = 0;
  let realCapsLockState = 'unknown'; // 'unknown' | 'on' | 'off'
  let capsDemoOverride = null;       // null | boolean (only for caps-lock-indicator inline keycap)
  let passwordBoxActive = false;

  // Pomodoro tick interval (host-driven canonical settlement)
  let pomodoroTickTimer = 0;
  let lastClockCheckMs = Date.now();

  // DOM references bound when stage initializes
  let stageCanvas = null;
  let stageCtx = null;
  let stageBox = null;
  let overlayStack = null;

  const reducedMotionQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function isEn() {
    return Boolean(window.KuroI18n && window.KuroI18n.lang === 'en');
  }

  function tr(zh, en) {
    return isEn() ? en : zh;
  }

  function showToast(msg) {
    if (window.KuroWorkshopAPI && typeof window.KuroWorkshopAPI.showToast === 'function') {
      window.KuroWorkshopAPI.showToast(msg);
    }
  }

  function createSessionToken() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function notifyListeners(reason, slug) {
    for (const fn of stateListeners) {
      try { fn({ reason, slug }); } catch (_) {}
    }
  }

  function onStateChange(fn) {
    if (typeof fn === 'function') stateListeners.add(fn);
    return () => stateListeners.delete(fn);
  }

  // --- Persistence Helpers (Host-owned localStorage, never opaque iframe) ---
  function loadPersistedPluginState(slug) {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + slug);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.formatVersion !== 1) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function savePersistedPluginState(slug, config, runtime) {
    try {
      const payload = {
        formatVersion: 1,
        savedAt: Date.now(),
        config: config || {},
        runtime: runtime || null
      };
      localStorage.setItem(STORAGE_PREFIX + slug, JSON.stringify(payload));
    } catch (_) {
      // Ignore quota / private browsing errors
    }
  }

  function getCanonicalConfig(manifest) {
    const slug = manifest.slug || manifest.id;
    if (persistedConfigs.has(slug)) {
      return Object.assign({}, persistedConfigs.get(slug));
    }
    const saved = loadPersistedPluginState(slug);
    let initial = manifest.defaultConfig || {};
    if (saved && saved.config && typeof saved.config === 'object') {
      // Migration: if old saved pomodoro had focusMinutes but no countdownMinutes, inherit once
      const migrated = Object.assign({}, saved.config);
      if (slug === 'pomodoro-timer' && migrated.countdownMinutes === undefined && Number.isFinite(Number(migrated.focusMinutes))) {
        migrated.countdownMinutes = Number(migrated.focusMinutes);
      }
      initial = Object.assign({}, initial, migrated);
    }
    const normalized = Schema
      ? Schema.normalizeConfigWithSchema(manifest.settingsSchema, manifest.defaultConfig, initial)
      : Object.assign({}, initial);
    persistedConfigs.set(slug, normalized);
    return Object.assign({}, normalized);
  }

  // --- Real Built-In Skin Loader (with skinSeq race guard & caching) ---
  function getSkinTemplate(skinId) {
    const list = (Spec && Spec.OFFICIAL_TEMPLATES) || [];
    return list.find((t) => t.id === skinId) || list[0] || null;
  }

  function getSkinDisplayName(skinId) {
    const entry = BUILTIN_SKINS.find((s) => s.id === skinId);
    return entry ? tr(entry.zh, entry.en) : skinId;
  }

  async function loadBuiltInSkin(skinId) {
    if (skinCache.has(skinId)) return skinCache.get(skinId);
    if (skinLoadingPromises.has(skinId)) return skinLoadingPromises.get(skinId);

    const tpl = getSkinTemplate(skinId);
    const p = (async () => {
      let rawSpec = null;
      if (tpl && tpl.file) {
        try {
          const res = await fetch(tpl.file, { cache: 'force-cache' });
          if (res.ok) rawSpec = await res.json();
        } catch (_) {
          // Fall back to template fallback spec
        }
      }
      if (!rawSpec && tpl && tpl.fallback) {
        rawSpec = tpl.fallback;
      }
      const resolved = rawSpec && Spec ? Spec.resolveSkin(rawSpec) : null;
      if (resolved) {
        skinCache.set(skinId, resolved);
      }
      skinLoadingPromises.delete(skinId);
      return resolved;
    })();
    skinLoadingPromises.set(skinId, p);
    return p;
  }

  function getCachedSkinOrFallback(skinId) {
    if (skinCache.has(skinId)) return skinCache.get(skinId);
    const tpl = getSkinTemplate(skinId);
    if (tpl && tpl.fallback && Spec) {
      return Spec.resolveSkin(tpl.fallback);
    }
    return null;
  }

  function commitPreparedSkin(skinId, resolved) {
    activeSkinId = skinId;
    activeResolvedSkin = resolved;
    if (pendingSkinCommit) {
      clearTimeout(pendingSkinCommit.fallbackTimer);
      pendingSkinCommit = null;
    }
    notifyListeners('skinChanged', skinId);
  }

  async function selectStageSkin(skinId, opts) {
    const options = opts || {};
    const requestedSkinId = BUILTIN_SKINS.some((s) => s.id === skinId) ? skinId : 'black';
    const prevSkinId = activeSkinId;
    const prevName = getSkinDisplayName(prevSkinId);
    skinSeq += 1;
    const mySkinSeq = skinSeq;

    if (pendingSkinCommit) {
      clearTimeout(pendingSkinCommit.fallbackTimer);
      pendingSkinCommit = null;
    }

    const resolved = await loadBuiltInSkin(requestedSkinId);
    if (mySkinSeq !== skinSeq || !resolved) return false;

    const toName = getSkinDisplayName(requestedSkinId);
    const theaterSession = sessionsBySlug.get('skin-swap-theater');
    const theaterLive = theaterSession && theaterSession.status === 'live';
    const useDeferredCurtain = !options.silent && theaterLive && theaterSession.config && theaterSession.config.transitionStyle === 'curtain';

    if (useDeferredCurtain && !prefersReducedMotion()) {
      const swapRequestId = `swap_${mySkinSeq}`;
      const fallbackTimer = setTimeout(() => {
        if (pendingSkinCommit && pendingSkinCommit.swapRequestId === swapRequestId && pendingSkinCommit.mySkinSeq === skinSeq) {
          commitPreparedSkin(requestedSkinId, resolved);
        }
      }, 520);
      pendingSkinCommit = { swapRequestId, skinId: requestedSkinId, resolved, mySkinSeq, fallbackTimer };
      dispatchPluginEvent('skinSwap', {
        fromSkinId: prevSkinId,
        fromSkinName: prevName,
        toSkinId: requestedSkinId,
        toSkinName: toName,
        swapRequestId,
        replay: Boolean(options.replay)
      });
      notifyListeners('skinPending', requestedSkinId);
      return true;
    }

    commitPreparedSkin(requestedSkinId, resolved);
    if (!options.silent) {
      dispatchPluginEvent('skinSwap', {
        fromSkinId: prevSkinId,
        fromSkinName: prevName,
        toSkinId: requestedSkinId,
        toSkinName: toName,
        replay: Boolean(options.replay)
      });
    }
    return true;
  }

  // --- Canonical Pomodoro / Countdown / Stopwatch Reducer (Clock-Anchored Date.now()) ---
  const POMO_MAX_FOCUS_MS = 720 * 60 * 1000;
  const POMO_MAX_BREAK_MS = 120 * 60 * 1000;
  const POMO_CELEBRATE_MS = 3600;

  function createDefaultPomodoroRuntime(cfg) {
    const mode = cfg.mode || 'pomodoro';
    const durMin = mode === 'countdown'
      ? (Number(cfg.countdownMinutes) || 25)
      : (Number(cfg.focusMinutes) || 25);
    const durMs = Math.max(60000, Math.min(POMO_MAX_FOCUS_MS, durMin * 60000));
    return {
      mode,
      phase: 'focus',
      status: 'idle',
      durationMs: mode === 'stopwatch' ? 0 : durMs,
      deadlineMs: null,
      remainingMs: mode === 'stopwatch' ? 0 : durMs,
      accumulatedMs: 0,
      startedAtMs: null,
      cycleId: 0,
      completionHandled: false,
      celebrateUntilMs: 0,
      laps: []
    };
  }

  function getPomodoroRuntime(cfg) {
    const slug = 'pomodoro-timer';
    if (persistedRuntimes.has(slug)) {
      return persistedRuntimes.get(slug);
    }
    const saved = loadPersistedPluginState(slug);
    let rt = createDefaultPomodoroRuntime(cfg);
    if (saved && saved.runtime && typeof saved.runtime === 'object') {
      const s = saved.runtime;
      rt = {
        mode: ['pomodoro', 'countdown', 'stopwatch'].includes(s.mode) ? s.mode : cfg.mode,
        phase: s.phase === 'break' ? 'break' : 'focus',
        status: ['idle', 'running', 'paused', 'completed'].includes(s.status) ? s.status : 'idle',
        durationMs: Number.isFinite(Number(s.durationMs)) ? Math.max(0, Number(s.durationMs)) : rt.durationMs,
        deadlineMs: Number.isFinite(Number(s.deadlineMs)) ? Number(s.deadlineMs) : null,
        remainingMs: Number.isFinite(Number(s.remainingMs)) ? Math.max(0, Number(s.remainingMs)) : rt.remainingMs,
        accumulatedMs: Number.isFinite(Number(s.accumulatedMs)) ? Math.max(0, Number(s.accumulatedMs)) : 0,
        startedAtMs: Number.isFinite(Number(s.startedAtMs)) ? Number(s.startedAtMs) : null,
        cycleId: Number.isFinite(Number(s.cycleId)) ? Number(s.cycleId) : 0,
        completionHandled: Boolean(s.completionHandled),
        celebrateUntilMs: 0,
        laps: Array.isArray(s.laps) ? s.laps.filter((x) => Number.isFinite(Number(x))).slice(0, 50) : []
      };
      // Align mode with canonical config
      if (rt.mode !== cfg.mode) {
        rt = createDefaultPomodoroRuntime(cfg);
      }
    }
    persistedRuntimes.set(slug, rt);
    return rt;
  }

  function getPomodoroPhaseTargetMs(cfg, mode, phase) {
    if (mode === 'stopwatch') return 0;
    if (mode === 'countdown') {
      return Math.max(60000, Math.min(POMO_MAX_FOCUS_MS, (Number(cfg.countdownMinutes) || 25) * 60000));
    }
    if (phase === 'break') {
      return Math.max(60000, Math.min(POMO_MAX_BREAK_MS, (Number(cfg.breakMinutes) || 5) * 60000));
    }
    return Math.max(60000, Math.min(POMO_MAX_FOCUS_MS, (Number(cfg.focusMinutes) || 25) * 60000));
  }

  function applyPomodoroMood(session, rt, now) {
    if (!session || session.status !== 'live') return;
    if (rt.celebrateUntilMs && now < rt.celebrateUntilMs) {
      session.visualPatch.mood = 'happy';
    } else if (rt.status === 'running' && (rt.mode === 'countdown' || (rt.mode === 'pomodoro' && rt.phase === 'focus'))) {
      session.visualPatch.mood = 'focused';
    } else {
      session.visualPatch.mood = 'normal';
    }
    recomputeCatVisuals();
  }

  function settlePomodoro(session, now, allowNotify) {
    if (!session || session.slug !== 'pomodoro-timer') return false;
    const cfg = session.config;
    const rt = session.runtime;
    if (!rt) return false;

    let changed = false;

    // System clock jump guard: if wall clock jumped backward >5s or forward >24h, stabilize anchor
    if (lastClockCheckMs && (now < lastClockCheckMs - 5000 || now > lastClockCheckMs + 86400000)) {
      if (rt.status === 'running') {
        if (rt.mode === 'stopwatch') {
          rt.startedAtMs = now;
        } else {
          rt.deadlineMs = now + Math.max(0, rt.remainingMs);
        }
        changed = true;
      }
    }
    lastClockCheckMs = now;

    // Expire timed celebration cleanly
    if (rt.celebrateUntilMs > 0 && now >= rt.celebrateUntilMs) {
      rt.celebrateUntilMs = 0;
      applyPomodoroMood(session, rt, now);
      changed = true;
    }

    if (rt.status !== 'running') return changed;

    if (rt.mode === 'stopwatch') {
      if (!Number.isFinite(rt.startedAtMs)) {
        rt.startedAtMs = now;
        changed = true;
      }
      return changed;
    }

    if (!Number.isFinite(rt.deadlineMs)) {
      rt.deadlineMs = now + Math.max(0, rt.remainingMs);
      changed = true;
    }

    const rem = rt.deadlineMs - now;
    if (rem > 0) {
      rt.remainingMs = rem;
      return changed;
    }

    // Atomic completion (cycleId + completionHandled ensures 0 duplicate celebrations)
    if (rt.mode === 'countdown') {
      if (!rt.completionHandled) {
        rt.remainingMs = 0;
        rt.deadlineMs = null;
        rt.status = 'completed';
        rt.completionHandled = true;
        rt.cycleId += 1;
        rt.celebrateUntilMs = now + POMO_CELEBRATE_MS;
        triggerBounce();
        applyPomodoroMood(session, rt, now);
        if (allowNotify) {
          showToast(tr('倒计时完成啦！和小猫休息一下吧', 'Countdown finished! Take a breather with KuroCat.'));
        }
        changed = true;
      }
      return changed;
    }

    // Pomodoro rollover from original deadline anchor (handles sleep/throttling mathematically)
    let cursorDeadline = rt.deadlineMs;
    let transitions = 0;
    let lastCompletedPhase = rt.phase;
    const focusMs = getPomodoroPhaseTargetMs(cfg, 'pomodoro', 'focus');
    const breakMs = getPomodoroPhaseTargetMs(cfg, 'pomodoro', 'break');

    while (cursorDeadline <= now && transitions < 400) {
      lastCompletedPhase = rt.phase;
      rt.phase = rt.phase === 'focus' ? 'break' : 'focus';
      const nextDur = rt.phase === 'break' ? breakMs : focusMs;
      rt.durationMs = nextDur;
      cursorDeadline += nextDur;
      rt.cycleId += 1;
      transitions += 1;
    }
    if (cursorDeadline <= now) {
      // Extreme multi-day sleep clamp
      const nextDur = rt.phase === 'break' ? breakMs : focusMs;
      rt.durationMs = nextDur;
      cursorDeadline = now + nextDur;
    }
    rt.deadlineMs = cursorDeadline;
    rt.remainingMs = Math.max(0, cursorDeadline - now);
    rt.completionHandled = false;
    rt.celebrateUntilMs = now + POMO_CELEBRATE_MS;
    triggerBounce();
    applyPomodoroMood(session, rt, now);

    if (allowNotify) {
      if (transitions > 1) {
        showToast(tr('已按时间自动同步到当前阶段', 'Synced timer phase to current time.'));
      } else if (lastCompletedPhase === 'focus') {
        showToast(tr('专注完成！进入小憩休息阶段', 'Focus complete! Starting short break.'));
      } else {
        showToast(tr('休息结束，开始新一轮专注吧', 'Break over! Starting next focus session.'));
      }
    }
    return true;
  }

  function reducePomodoroCommand(session, command, payload) {
    const now = Date.now();
    const cfg = session.config;
    const rt = session.runtime;
    if (!rt) return;

    settlePomodoro(session, now, false);

    if (command === 'start') {
      if (rt.status === 'running') {
        ensurePomodoroTicker();
        return;
      }
      if (rt.mode === 'stopwatch') {
        rt.startedAtMs = now;
        rt.status = 'running';
      } else {
        if (rt.status === 'completed' || rt.remainingMs <= 0) {
          const target = getPomodoroPhaseTargetMs(cfg, rt.mode, rt.phase);
          rt.durationMs = target;
          rt.remainingMs = target;
        }
        rt.deadlineMs = now + rt.remainingMs;
        rt.status = 'running';
        rt.completionHandled = false;
      }
      ensurePomodoroTicker();
      applyPomodoroMood(session, rt, now);
    } else if (command === 'pause') {
      if (rt.status !== 'running') return;
      if (rt.mode === 'stopwatch') {
        if (Number.isFinite(rt.startedAtMs)) {
          rt.accumulatedMs = Math.max(0, rt.accumulatedMs + Math.max(0, now - rt.startedAtMs));
        }
        rt.startedAtMs = null;
      } else {
        rt.remainingMs = Number.isFinite(rt.deadlineMs) ? Math.max(0, rt.deadlineMs - now) : rt.remainingMs;
        rt.deadlineMs = null;
      }
      rt.status = 'paused';
      rt.celebrateUntilMs = 0;
      applyPomodoroMood(session, rt, now);
    } else if (command === 'restart') {
      const target = getPomodoroPhaseTargetMs(cfg, rt.mode, rt.phase);
      rt.durationMs = target;
      rt.remainingMs = target;
      rt.deadlineMs = now + target;
      rt.status = 'running';
      rt.completionHandled = false;
      rt.celebrateUntilMs = 0;
      ensurePomodoroTicker();
      applyPomodoroMood(session, rt, now);
    } else if (command === 'reset') {
      rt.celebrateUntilMs = 0;
      rt.completionHandled = false;
      rt.deadlineMs = null;
      rt.startedAtMs = null;
      rt.status = 'idle';
      if (rt.mode === 'stopwatch') {
        rt.accumulatedMs = 0;
        rt.laps = [];
      } else {
        rt.phase = 'focus';
        const target = getPomodoroPhaseTargetMs(cfg, rt.mode, 'focus');
        rt.durationMs = target;
        rt.remainingMs = target;
      }
      applyPomodoroMood(session, rt, now);
    } else if (command === 'addTime') {
      if (rt.mode === 'stopwatch') return;
      const deltaMin = Math.max(1, Math.min(60, Math.round(Number(payload && payload.deltaMinutes) || 1)));
      const maxMs = (rt.mode === 'pomodoro' && rt.phase === 'break') ? POMO_MAX_BREAK_MS : POMO_MAX_FOCUS_MS;
      const curRem = rt.status === 'running' && Number.isFinite(rt.deadlineMs)
        ? Math.max(0, rt.deadlineMs - now)
        : rt.remainingMs;
      if (rt.durationMs >= maxMs && curRem >= maxMs) {
        showToast(tr(
          `已达到单轮最长时间上限（${Math.round(maxMs / 60000)} 分钟）`,
          `Reached maximum duration (${Math.round(maxMs / 60000)} min)`
        ));
        return;
      }
      const addMs = Math.min(deltaMin * 60000, Math.max(0, maxMs - curRem));
      if (addMs <= 0) return;
      rt.durationMs = Math.min(maxMs, Math.max(rt.durationMs + addMs, curRem + addMs));
      rt.remainingMs = curRem + addMs;
      if (rt.status === 'running') {
        rt.deadlineMs = now + rt.remainingMs;
      } else if (rt.status === 'completed') {
        rt.status = 'paused';
        rt.completionHandled = false;
      }
    } else if (command === 'skipPhase') {
      if (rt.mode !== 'pomodoro') return;
      const wasRunning = rt.status === 'running';
      rt.phase = rt.phase === 'focus' ? 'break' : 'focus';
      const target = getPomodoroPhaseTargetMs(cfg, 'pomodoro', rt.phase);
      rt.durationMs = target;
      rt.remainingMs = target;
      rt.completionHandled = false;
      rt.celebrateUntilMs = 0;
      rt.cycleId += 1;
      if (wasRunning) {
        rt.deadlineMs = now + target;
        rt.status = 'running';
      } else {
        rt.deadlineMs = null;
        rt.status = 'idle';
      }
      applyPomodoroMood(session, rt, now);
    } else if (command === 'lap') {
      if (rt.mode !== 'stopwatch') return;
      const elapsed = rt.status === 'running' && Number.isFinite(rt.startedAtMs)
        ? Math.max(0, rt.accumulatedMs + Math.max(0, now - rt.startedAtMs))
        : Math.max(0, rt.accumulatedMs);
      rt.laps = (Array.isArray(rt.laps) ? rt.laps.slice(-49) : []).concat([elapsed]);
    }

    session.revision += 1;
    persistedRuntimes.set(session.slug, rt);
    savePersistedPluginState(session.slug, session.config, rt);
    broadcastStateSync(session, 'command', false);
    notifyListeners('runtimeUpdated', session.slug);
  }

  function applyPomodoroConfigChange(session, prevCfg, nextCfg) {
    const now = Date.now();
    const rt = session.runtime;
    if (!rt) return;

    settlePomodoro(session, now, false);

    // Mode switched: reset cleanly to idle target for the new mode (never inherits running or leaks focus/countdown!)
    if (prevCfg.mode !== nextCfg.mode) {
      const fresh = createDefaultPomodoroRuntime(nextCfg);
      fresh.cycleId = rt.cycleId + 1;
      session.runtime = fresh;
      persistedRuntimes.set(session.slug, fresh);
      applyPomodoroMood(session, fresh, now);
      return;
    }

    // Duration edited in place: only adjust active phase on commit, preserve elapsed if running/paused!
    const focusChanged = prevCfg.focusMinutes !== nextCfg.focusMinutes;
    const breakChanged = prevCfg.breakMinutes !== nextCfg.breakMinutes;
    const countdownChanged = prevCfg.countdownMinutes !== nextCfg.countdownMinutes;

    const affectsActivePhase =
      (nextCfg.mode === 'pomodoro' && rt.phase === 'focus' && focusChanged) ||
      (nextCfg.mode === 'pomodoro' && rt.phase === 'break' && breakChanged) ||
      (nextCfg.mode === 'countdown' && countdownChanged);

    if (affectsActivePhase) {
      const newDurMs = getPomodoroPhaseTargetMs(nextCfg, nextCfg.mode, rt.phase);
      if (rt.status === 'idle' || rt.status === 'completed') {
        rt.durationMs = newDurMs;
        rt.remainingMs = newDurMs;
        rt.deadlineMs = null;
        if (rt.status === 'completed') {
          rt.status = 'idle';
          rt.completionHandled = false;
        }
      } else {
        const curRem = rt.status === 'running' && Number.isFinite(rt.deadlineMs)
          ? Math.max(0, rt.deadlineMs - now)
          : rt.remainingMs;
        const elapsed = Math.max(0, rt.durationMs - curRem);
        rt.durationMs = newDurMs;
        rt.remainingMs = Math.max(1000, newDurMs - elapsed);
        if (rt.status === 'running') {
          rt.deadlineMs = now + rt.remainingMs;
        }
      }
      persistedRuntimes.set(session.slug, rt);
    }
  }

  function ensurePomodoroTicker() {
    if (pomodoroTickTimer) return;
    pomodoroTickTimer = setInterval(() => {
      const pomo = sessionsBySlug.get('pomodoro-timer');
      // Keep ticker alive while session is loading so slow-ready sessions never lose settlement! (R1)
      if (!pomo || pomo.status === 'disposed' || pomo.status === 'error') {
        clearInterval(pomodoroTickTimer);
        pomodoroTickTimer = 0;
        return;
      }
      if (pomo.status !== 'live') return;
      if (settlePomodoro(pomo, Date.now(), true)) {
        pomo.revision += 1;
        savePersistedPluginState(pomo.slug, pomo.config, pomo.runtime);
        broadcastStateSync(pomo, 'tick', false);
        notifyListeners('runtimeUpdated', pomo.slug);
      }
    }, 250);
  }

  // --- Trusted Shell Builder & Sandbox Mounting (P0-03, P0-04, P1-11, P1-12) ---
  async function loadSdkSource() {
    if (sdkSourceCache) return sdkSourceCache;
    if (sdkSourcePromise) return sdkSourcePromise;
    sdkSourcePromise = (async () => {
      const res = await fetch('./plugin-sdk.js?v=20261212c', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`SDK HTTP ${res.status}`);
      const text = await res.text();
      if (!text.trim()) throw new Error('Empty SDK source');
      sdkSourceCache = text;
      return text;
    })();
    try {
      return await sdkSourcePromise;
    } catch (err) {
      sdkSourcePromise = null;
      throw err;
    }
  }

  function buildSandboxedSrcdoc(rawHtml, sdkCode, sessionId) {
    const safeSessionLiteral = JSON.stringify(String(sessionId));
    // Strict CSP injected FIRST in trusted host shell before any untrusted HTML!
    const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; connect-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />`;
    const sdkBlock = `<script>window.__KURO_SESSION_ID__=${safeSessionLiteral};window.__KURO_PROTOCOL_VERSION__=${PROTOCOL_VERSION};</script><script>${sdkCode}</script>`;

    // Strip dangerous meta-refresh / base / doctype from untrusted HTML so our trusted head always comes first
    let cleaned = String(rawHtml || '')
      .replace(/<!DOCTYPE[^>]*>/gi, '')
      .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?\s*refresh\b[^>]*>/gi, '')
      .replace(/<base\b[^>]*>/gi, '');

    // Extract inner body/style/script safely without relying on a spoofable comment <head>
    const styleAndBody = cleaned
      .replace(/<\/?html\b[^>]*>/gi, '')
      .replace(/<\/?head\b[^>]*>/gi, '')
      .replace(/<\/?body\b[^>]*>/gi, '');

    return `<!DOCTYPE html><html lang="${isEn() ? 'en' : 'zh-CN'}"><head><meta charset="UTF-8" />${cspMeta}${sdkBlock}</head><body>${styleAndBody}</body></html>`;
  }

  function applyInteractiveIframeLayout(session) {
    if (!session || !session.iframe) return;
    const iframe = session.iframe;
    if (!session.manifest.interactiveOverlay) {
      iframe.className = 'pstage-overlay-frame is-passthrough';
      iframe.style.width = '';
      iframe.style.height = '';
      iframe.style.transform = '';
      iframe.style.transformOrigin = '';
      return;
    }
    const pos = (session.config && session.config.position) || 'top-right';
    const w = Math.max(140, Math.min(280, session.widgetWidth || (session.config && session.config.compact ? 192 : 240)));
    const h = Math.max(96, Math.min(340, session.widgetHeight || (session.config && session.config.compact ? 132 : 206)));
    iframe.className = `pstage-overlay-frame is-interactive pos-${pos}`;
    iframe.style.width = `${w}px`;
    iframe.style.height = `${h}px`;

    // Scale interactive overlay cleanly on narrower stages so it never covers the cat's face (R7)
    const stageW = stageBox ? stageBox.clientWidth : 560;
    const scale = stageW > 0 && stageW < 500
      ? Math.max(0.60, Math.min(0.92, (stageW - 18) / 530))
      : 1;
    const originMap = {
      'top-right': 'top right',
      'top-left': 'top left',
      'bottom-right': 'bottom right',
      'bottom-left': 'bottom left'
    };
    iframe.style.transformOrigin = originMap[pos] || 'top right';
    iframe.style.transform = scale < 0.995 ? `scale(${scale.toFixed(3)})` : '';
  }

  function relayoutInteractiveOverlays() {
    for (const session of sessionsBySlug.values()) {
      if (session.status === 'live' && session.manifest && session.manifest.interactiveOverlay) {
        applyInteractiveIframeLayout(session);
      }
    }
  }

  function postToSession(session, payload) {
    if (!session || session.status === 'disposed' || session.status === 'error') return;
    if (!session.iframe || !session.iframe.contentWindow) return;
    try {
      session.iframe.contentWindow.postMessage(
        Object.assign({ __kuroHost: 1, protocolVersion: PROTOCOL_VERSION, sessionId: session.sessionId }, payload),
        '*'
      );
    } catch (_) {}
  }

  function broadcastStateSync(session, source, configChanged) {
    if (!session || session.status !== 'live') return;
    postToSession(session, {
      type: 'stateSync',
      config: Object.assign({}, session.config),
      runtime: session.runtime ? Object.assign({}, session.runtime) : null,
      revision: session.revision,
      source: source || 'host',
      configChanged: Boolean(configChanged)
    });
  }

  function hasPerm(session, perm) {
    return Boolean(session && session.manifest && Array.isArray(session.manifest.permissions) && session.manifest.permissions.includes(perm));
  }

  function disposeSession(session, reason) {
    if (!session || session.status === 'disposed') return;
    const slug = session.slug;
    session.status = 'disposed';
    session.disposeReason = reason || 'unmount';
    clearTimeout(session.loadDeadlineTimer);
    session.loadDeadlineTimer = 0;
    try { session.abortController.abort(); } catch (_) {}

    if (session.slug === 'pomodoro-timer' && session.runtime) {
      settlePomodoro(session, Date.now(), false);
      savePersistedPluginState(session.slug, session.config, session.runtime);
    }
    if (session.slug === 'caps-lock-indicator') {
      capsDemoOverride = null;
    }
    if (session.slug === 'paw-cover-privacy') {
      passwordBoxActive = false;
    }
    if (session.slug === 'skin-swap-theater' && pendingSkinCommit) {
      commitPreparedSkin(pendingSkinCommit.skinId, pendingSkinCommit.resolved);
    }

    if (session.iframe) {
      try {
        session.iframe.srcdoc = '';
        session.iframe.remove();
      } catch (_) {}
      session.iframe = null;
    }
    session.visualPatch = {};
    sessionsById.delete(session.sessionId);
    if (sessionsBySlug.get(slug) === session) {
      sessionsBySlug.delete(slug);
    }
    recomputeCatVisuals();
    notifyListeners('sessionDisposed', slug);
  }

  function failSession(session, code, userMessage, diagnostic) {
    // Protect terminal states: once error or disposed, preserve first root cause (e.g. LOAD_TIMEOUT, R13)!
    if (!session || (session.status !== 'loading' && session.status !== 'live')) return;
    session.status = 'error';
    session.errorInfo = {
      code: code || 'RUNTIME_ERROR',
      message: userMessage || tr('预览暂时未能启动，可点击重试。', 'Preview could not start. Please try again.'),
      diagnostic: String(diagnostic || '')
    };
    clearTimeout(session.loadDeadlineTimer);
    session.loadDeadlineTimer = 0;
    try { session.abortController.abort(); } catch (_) {}

    // Truly destroy iframe & clear all visual effects (P1-11)
    if (session.iframe) {
      try {
        session.iframe.srcdoc = '';
        session.iframe.remove();
      } catch (_) {}
      session.iframe = null;
    }
    session.visualPatch = {};
    sessionsById.delete(session.sessionId);
    recomputeCatVisuals();
    notifyListeners('sessionError', session.slug);
  }

  async function mountPlugin(manifest) {
    if (!manifest || !manifest.slug) return null;
    const slug = manifest.slug;

    // Dispose any existing session for this slug first
    if (sessionsBySlug.has(slug)) {
      disposeSession(sessionsBySlug.get(slug), 'remount');
    }

    const supportsWeb = !(manifest.webPreview && manifest.webPreview.supported === false);
    const config = getCanonicalConfig(manifest);
    const runtime = slug === 'pomodoro-timer' ? getPomodoroRuntime(config) : null;

    const session = {
      sessionId: createSessionToken(),
      slug,
      manifest,
      config,
      runtime,
      revision: 1,
      status: supportsWeb ? 'loading' : 'desktop-only',
      abortController: new AbortController(),
      loadDeadlineTimer: 0,
      iframe: null,
      visualPatch: {},
      widgetWidth: 0,
      widgetHeight: 0,
      errorInfo: null,
      msgWindowStart: 0,
      msgWindowCount: 0
    };

    sessionsBySlug.set(slug, session);
    if (!supportsWeb) {
      notifyListeners('sessionMounted', slug);
      return session;
    }

    // Permission gate: require overlay:render to mount sandbox iframe (P1-12)
    if (!hasPerm(session, 'overlay:render')) {
      failSession(session, 'MISSING_OVERLAY_PERM', tr('该插件未声明浮层显示权限，无法挂载预览。', 'This plugin did not declare overlay permission.'), 'missing overlay:render');
      return session;
    }

    sessionsById.set(session.sessionId, session);
    notifyListeners('sessionLoading', slug);

    // Total load deadline starts BEFORE fetch begins (P1-11)
    session.loadDeadlineTimer = setTimeout(() => {
      if (session.status === 'loading' && sessionsBySlug.get(slug) === session) {
        failSession(
          session,
          'LOAD_TIMEOUT',
          tr('插件加载超时，请重试。', 'Plugin preview timed out. Please retry.'),
          `Load/handshake exceeded ${LOAD_DEADLINE_MS}ms`
        );
      }
    }, LOAD_DEADLINE_MS);

    try {
      const [sdkCode, entryRes] = await Promise.all([
        loadSdkSource(),
        fetch(`${manifest.entryPath}?v=20261212c`, {
          cache: 'no-cache',
          signal: session.abortController.signal
        })
      ]);
      if (session.status !== 'loading' || sessionsBySlug.get(slug) !== session) return session;
      if (!entryRes.ok) {
        throw new Error(`Entry HTTP ${entryRes.status}`);
      }
      const entryHtml = await entryRes.text();
      // Crucial post-text() race guard (P0-03)!
      if (session.status !== 'loading' || sessionsBySlug.get(slug) !== session) return session;
      if (!entryHtml.trim()) {
        throw new Error('Empty plugin entry HTML');
      }

      if (!overlayStack) {
        throw new Error('Overlay container not mounted');
      }

      const iframe = document.createElement('iframe');
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.setAttribute('referrerpolicy', 'no-referrer');
      iframe.setAttribute('title', tr(manifest.name, manifest.nameEn || manifest.name));
      iframe.dataset.pluginSlug = slug;
      session.iframe = iframe;
      applyInteractiveIframeLayout(session);
      iframe.srcdoc = buildSandboxedSrcdoc(entryHtml, sdkCode, session.sessionId);
      overlayStack.appendChild(iframe);

      if (slug === 'pomodoro-timer') {
        settlePomodoro(session, Date.now(), false);
        ensurePomodoroTicker();
      }
    } catch (err) {
      // Ignore late abort/rejections after session already transitioned to error (LOAD_TIMEOUT) or disposed (R13)
      if (session.status !== 'loading' || sessionsBySlug.get(slug) !== session) return session;
      failSession(
        session,
        'FETCH_ERROR',
        tr('预览暂时未能启动，请检查网络后重试。', 'Preview could not load. Please try again.'),
        err && err.message ? err.message : String(err)
      );
    }

    return session;
  }

  function unmountPlugin(slug) {
    const session = sessionsBySlug.get(slug);
    if (session) disposeSession(session, 'user_unmount');
  }

  function unmountAllPlugins() {
    for (const session of Array.from(sessionsBySlug.values())) {
      disposeSession(session, 'unmount_all');
    }
    if (pomodoroTickTimer) {
      clearInterval(pomodoroTickTimer);
      pomodoroTickTimer = 0;
    }
    // Reset transient cat states cleanly
    typingTimestamps = [];
    lastTapMs = 0;
    passwordBoxActive = false;
    capsDemoOverride = null;
    if (catState) {
      catState.frontPawPose = 'keyboard';
      catState.frontPawCoverProgress = 0;
      catState.eyePose = 'normal';
      catState.earFold = 0;
    }
    recomputeCatVisuals();
  }

  function updatePluginConfig(slug, patch, source) {
    const session = sessionsBySlug.get(slug);
    const manifest = session ? session.manifest : null;
    if (!manifest) return null;
    const prevCfg = Object.assign({}, session.config);
    const merged = Object.assign({}, prevCfg, patch || {});
    const normalized = Schema
      ? Schema.normalizeConfigWithSchema(manifest.settingsSchema, manifest.defaultConfig, merged)
      : merged;

    session.config = normalized;
    persistedConfigs.set(slug, Object.assign({}, normalized));

    if (slug === 'pomodoro-timer') {
      applyPomodoroConfigChange(session, prevCfg, normalized);
    }
    if (manifest.interactiveOverlay) {
      applyInteractiveIframeLayout(session);
    }

    session.revision += 1;
    savePersistedPluginState(slug, normalized, session.runtime);
    broadcastStateSync(session, source || 'host', true);
    notifyListeners('configUpdated', slug);
    return normalized;
  }

  function resetPluginConfig(slug) {
    const session = sessionsBySlug.get(slug);
    if (!session || !session.manifest) return;
    const defaults = Schema
      ? Schema.normalizeConfigWithSchema(session.manifest.settingsSchema, session.manifest.defaultConfig, {})
      : Object.assign({}, session.manifest.defaultConfig || {});
    session.config = defaults;
    persistedConfigs.set(slug, Object.assign({}, defaults));
    if (slug === 'pomodoro-timer') {
      const fresh = createDefaultPomodoroRuntime(defaults);
      session.runtime = fresh;
      persistedRuntimes.set(slug, fresh);
      applyPomodoroMood(session, fresh, Date.now());
    }
    if (session.manifest.interactiveOverlay) {
      applyInteractiveIframeLayout(session);
    }
    session.revision += 1;
    savePersistedPluginState(slug, defaults, session.runtime);
    broadcastStateSync(session, 'reset', true);
    notifyListeners('configUpdated', slug);
  }

  // --- Multi-Plugin Visual State Arbitration ---
  const MOOD_PRIORITY = { normal: 0, focused: 1, happy: 2, excited: 3, shy: 4 };
  const PRIVACY_PRIORITY = { closedEyes: 1, peek: 2, paws: 3 };

  let mergedVisual = {
    opacity: 1,
    transitionMs: 220,
    privacyCover: false,
    privacyStyle: 'paws',
    earFold: 0,
    mood: 'normal'
  };

  function triggerBounce() {
    if (prefersReducedMotion()) return;
    bounceVel = -165; // px/s impulse (dt-driven!)
  }

  function recomputeCatVisuals() {
    let minOpacity = 1;
    let transMs = 220;
    let privacyCover = false;
    let privacyStyle = 'paws';
    let bestPrivPrio = 0;
    let maxEarFold = 0;
    let bestMood = 'normal';
    let bestMoodPrio = 0;

    for (const s of sessionsBySlug.values()) {
      if (s.status !== 'live' || !s.visualPatch) continue;
      const vp = s.visualPatch;
      if (typeof vp.opacity === 'number' && vp.opacity < minOpacity) {
        minOpacity = vp.opacity;
        if (typeof vp.transitionMs === 'number') transMs = vp.transitionMs;
      }
      if (vp.privacyCover) {
        privacyCover = true;
        const st = ['paws', 'peek', 'closedEyes'].includes(vp.privacyStyle) ? vp.privacyStyle : 'paws';
        const pr = PRIVACY_PRIORITY[st] || 1;
        if (pr >= bestPrivPrio) {
          bestPrivPrio = pr;
          privacyStyle = st;
        }
      }
      if (typeof vp.earFold === 'number' && vp.earFold > maxEarFold) {
        maxEarFold = vp.earFold;
      }
      if (typeof vp.mood === 'string' && (MOOD_PRIORITY[vp.mood] || 0) > bestMoodPrio) {
        bestMoodPrio = MOOD_PRIORITY[vp.mood] || 0;
        bestMood = vp.mood;
      }
    }

    mergedVisual = {
      opacity: minOpacity,
      transitionMs: transMs,
      privacyCover,
      privacyStyle,
      earFold: maxEarFold,
      mood: bestMood
    };
    targetOpacity = minOpacity;
    opacityTransitionMs = transMs;
  }

  // --- Host Message Receiver (Strict Source + Token + Protocol + Schema Enforcement) ---
  function handleSandboxMessage(e) {
    const data = e && e.data;
    if (!data || data.__kuroPlugin !== 1 || data.protocolVersion !== PROTOCOL_VERSION) return;
    if (typeof data.sessionId !== 'string' || data.sessionId.length < 16) return;

    const session = sessionsById.get(data.sessionId);
    if (!session || session.status === 'disposed' || session.status === 'error') return;
    if (!session.iframe || e.source !== session.iframe.contentWindow) return;

    // Rate & size limiting
    const now = performance.now();
    if (now - session.msgWindowStart > 1000) {
      session.msgWindowStart = now;
      session.msgWindowCount = 0;
    }
    session.msgWindowCount += 1;
    if (session.msgWindowCount > MAX_MSG_PER_SEC) return;

    try {
      if (JSON.stringify(data).length > MAX_PAYLOAD_BYTES) return;
    } catch (_) {
      return;
    }

    if (data.type === 'ready') {
      // Ready is ONLY accepted once during loading -> live!
      if (session.status !== 'loading') return;
      clearTimeout(session.loadDeadlineTimer);
      session.loadDeadlineTimer = 0;
      session.status = 'live';
      const rect = stageCanvas ? stageCanvas.getBoundingClientRect() : { width: 540, height: 480 };
      postToSession(session, {
        type: 'init',
        manifest: session.manifest,
        config: Object.assign({}, session.config),
        runtime: session.runtime ? Object.assign({}, session.runtime) : null,
        revision: session.revision,
        locale: isEn() ? 'en' : 'zh',
        permissions: session.manifest.permissions.slice(),
        skin: { id: activeSkinId, name: getSkinDisplayName(activeSkinId) },
        stage: { width: Math.round(rect.width || 540), height: Math.round(rect.height || 480) }
      });

      // Push initial real input states if authorized
      if (hasPerm(session, 'events:capslock')) {
        const eff = getEffectiveCapsState();
        postToSession(session, {
          type: 'event',
          event: 'capsLock',
          payload: eff === 'unknown' ? { state: 'unknown', active: false } : { state: eff, active: eff === 'on' }
        });
      }
      if (hasPerm(session, 'events:password-state')) {
        postToSession(session, {
          type: 'event',
          event: 'passwordFocus',
          payload: { active: Boolean(passwordBoxActive) }
        });
      }
      if (session.slug === 'pomodoro-timer') {
        settlePomodoro(session, Date.now(), false);
        applyPomodoroMood(session, session.runtime, Date.now());
        ensurePomodoroTicker();
      }
      notifyListeners('sessionLive', session.slug);
      return;
    }

    if (data.type === 'runtimeError') {
      failSession(
        session,
        'RUNTIME_ERROR',
        tr('插件运行出现异常，已自动停止。', 'The plugin encountered an error and was stopped.'),
        String(data.message || 'Unknown error').slice(0, 260)
      );
      return;
    }

    // All subsequent message types require live session!
    if (session.status !== 'live') return;

    if (data.type === 'catState') {
      if (!hasPerm(session, 'cat:visual-state')) return;
      const patch = data.state;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return;

      if (typeof patch.opacity === 'number' && Number.isFinite(patch.opacity)) {
        session.visualPatch.opacity = Math.max(0.12, Math.min(1, patch.opacity));
      }
      if (typeof patch.transitionMs === 'number' && Number.isFinite(patch.transitionMs)) {
        session.visualPatch.transitionMs = Math.max(40, Math.min(1200, patch.transitionMs));
      }
      if (typeof patch.privacyCover === 'boolean') {
        session.visualPatch.privacyCover = patch.privacyCover;
      }
      if (typeof patch.privacyStyle === 'string' && ['paws', 'peek', 'closedEyes'].includes(patch.privacyStyle)) {
        session.visualPatch.privacyStyle = patch.privacyStyle;
      }
      if (typeof patch.earFold === 'number' && Number.isFinite(patch.earFold)) {
        session.visualPatch.earFold = Math.max(0, Math.min(1, patch.earFold));
      }
      if (typeof patch.mood === 'string' && Object.prototype.hasOwnProperty.call(MOOD_PRIORITY, patch.mood)) {
        session.visualPatch.mood = patch.mood;
      }
      if (patch.bounce === true) {
        triggerBounce();
      }
      if (patch.skinSwapAnim === 'sparkle' && !prefersReducedMotion() && catState) {
        spawnStageSparkles(8);
      }
      recomputeCatVisuals();
      return;
    }

    if (data.type === 'configPatch') {
      if (!data.patch || typeof data.patch !== 'object' || Array.isArray(data.patch)) return;
      updatePluginConfig(session.slug, data.patch, 'plugin');
      return;
    }

    if (data.type === 'command') {
      const cmd = typeof data.command === 'string' ? data.command : '';
      if (session.slug === 'pomodoro-timer') {
        reducePomodoroCommand(session, cmd, data.payload || {});
      } else if (session.slug === 'skin-swap-theater' && cmd === 'commitSkinSwap') {
        const reqId = data.payload && data.payload.swapRequestId;
        if (pendingSkinCommit && pendingSkinCommit.swapRequestId === reqId && pendingSkinCommit.mySkinSeq === skinSeq) {
          commitPreparedSkin(pendingSkinCommit.skinId, pendingSkinCommit.resolved);
        }
      }
      return;
    }

    if (data.type === 'resize') {
      if (!session.manifest.interactiveOverlay) {
        postToSession(session, { type: 'resizeAck', accepted: false });
        return;
      }
      const w = Number.isFinite(Number(data.width)) ? Math.max(140, Math.min(280, Math.round(Number(data.width)))) : session.widgetWidth;
      const h = Number.isFinite(Number(data.height)) ? Math.max(96, Math.min(340, Math.round(Number(data.height)))) : session.widgetHeight;
      session.widgetWidth = w;
      session.widgetHeight = h;
      applyInteractiveIframeLayout(session);
      postToSession(session, { type: 'resizeAck', accepted: true, width: w, height: h });
      return;
    }

    if (data.type === 'pointerProxy') {
      if (!session.iframe || !stageCanvas) return;
      if (!data.hovering) {
        handleStagePointerLeave();
        return;
      }
      const cx = Number(data.clientX);
      const cy = Number(data.clientY);
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
      const iRect = session.iframe.getBoundingClientRect();
      handleStagePointerClientXY(iRect.left + cx, iRect.top + cy);
      return;
    }

    if (data.type === 'typingBeatProxy') {
      const hand = data.hand === 'right' ? 'right' : 'left';
      emitSanitizedTypingBeat({ hand, suppressKeyLabel: true });
      return;
    }

    if (data.type === 'capsLockProxy') {
      if (typeof data.active === 'boolean') {
        applyRealCapsLockState(data.active);
      }
      return;
    }

    if (data.type === 'escapeRequest') {
      if (window.KuroPlugins && typeof window.KuroPlugins.handleEscape === 'function') {
        window.KuroPlugins.handleEscape();
      }
      return;
    }

    if (data.type === 'toast') {
      const text = typeof data.message === 'string' ? data.message.trim().slice(0, 120) : '';
      if (text) showToast(text);
    }
  }

  // --- Event Dispatch (Strictly Permission-Gated) ---
  const EVENT_PERMISSION_MAP = {
    typingBeat: 'events:typing-rhythm',
    mouseHover: 'events:hover',
    passwordFocus: 'events:password-state',
    capsLock: 'events:capslock',
    skinSwap: 'events:skin-swap'
  };

  function dispatchPluginEvent(eventName, payload) {
    const reqPerm = EVENT_PERMISSION_MAP[eventName];
    for (const session of sessionsBySlug.values()) {
      if (session.status !== 'live') continue;
      if (reqPerm && !hasPerm(session, reqPerm)) continue;
      postToSession(session, { type: 'event', event: eventName, payload: payload || {} });
    }
  }

  function broadcastLocaleChange() {
    const loc = isEn() ? 'en' : 'zh';
    for (const session of sessionsBySlug.values()) {
      if (session.status !== 'live') continue;
      postToSession(session, { type: 'localeChange', locale: loc });
    }
  }

  // --- Natural Input Pipelines (Real Keyboard, Pointer, CapsLock, Password Box) ---
  function computeCurrentKpm(nowMs) {
    const cutoff = nowMs - 8000;
    while (typingTimestamps.length && typingTimestamps[0] < cutoff) {
      typingTimestamps.shift();
    }
    if (typingTimestamps.length === 0) return 0;
    const spanMs = Math.max(1800, nowMs - typingTimestamps[0]);
    return Math.round((typingTimestamps.length / spanMs) * 60000);
  }

  function emitSanitizedTypingBeat(opts) {
    const options = opts || {};
    const isPrivacyCovered = mergedVisual.privacyCover && mergedVisual.privacyStyle !== 'closedEyes';

    // Privacy guarantee (matching desktop): suppress typingBeat dispatch entirely while password field is focused!
    if (passwordBoxActive || options.fromPasswordInput) {
      if (catState && activeResolvedSkin && Renderer && isPrivacyCovered) {
        typingHandParity = (typingHandParity + 1) & 1;
        const hand = options.hand || (typingHandParity === 0 ? 'left' : 'right');
        catState.earTwitch = hand === 'left' ? -0.35 : 0.35;
      }
      return;
    }

    const nowMs = Date.now();
    typingTimestamps.push(nowMs);
    typingBeatSeq += 1;
    lastTapMs = performance.now();
    const kpm = computeCurrentKpm(nowMs);
    typingHandParity = (typingHandParity + 1) & 1;
    const hand = options.hand || (typingHandParity === 0 ? 'left' : 'right');

    const suppressBadge = Boolean(options.suppressKeyLabel || mergedVisual.privacyCover);

    if (catState && activeResolvedSkin && Renderer) {
      if (isPrivacyCovered) {
        // Privacy cover active: paws stay firmly over eyes, NEVER spawn plaintext key badge or move covered paws!
        catState.earTwitch = hand === 'left' ? -0.35 : 0.35;
      } else if (options.cap) {
        Renderer.triggerKeyTap(catState, activeResolvedSkin, options.cap, { suppressBadge });
      } else {
        Renderer.triggerKeyTap(catState, activeResolvedSkin, null, { suppressBadge });
      }
    }

    const payload = {
      seq: typingBeatSeq,
      ts: nowMs,
      hand,
      kpm,
      intensity: Math.min(1.5, 0.55 + kpm / 180)
    };
    if (Number.isFinite(options.originX) && Number.isFinite(options.originY)) {
      payload.originX = Math.max(0, Math.min(1, options.originX));
      payload.originY = Math.max(0, Math.min(1, options.originY));
    }
    dispatchPluginEvent('typingBeat', payload);
  }

  function getEffectiveCapsState() {
    if (capsDemoOverride !== null) return capsDemoOverride ? 'on' : 'off';
    return realCapsLockState;
  }

  function setCapsDemoState(nextBool) {
    capsDemoOverride = Boolean(nextBool);
    dispatchPluginEvent('capsLock', { state: capsDemoOverride ? 'on' : 'off', active: capsDemoOverride });
    notifyListeners('capsChanged', 'caps-lock-indicator');
  }

  function applyRealCapsLockState(isOn) {
    if (!stageActive) return;
    const active = Boolean(isOn);
    const nextState = active ? 'on' : 'off';
    const prevEffective = getEffectiveCapsState();
    realCapsLockState = nextState;
    // Real keyboard state always overrides local inline demo toggle (P1-08 / R6)
    capsDemoOverride = null;
    if (prevEffective !== nextState) {
      dispatchPluginEvent('capsLock', { state: nextState, active });
      notifyListeners('capsChanged', 'caps-lock-indicator');
    }
  }

  function sampleCapsLockEvent(e) {
    if (!e || typeof e.getModifierState !== 'function') return;
    applyRealCapsLockState(Boolean(e.getModifierState('CapsLock')));
  }

  function setPasswordExperienceActive(active) {
    const next = Boolean(active);
    if (passwordBoxActive === next) return;
    passwordBoxActive = next;
    dispatchPluginEvent('passwordFocus', { active: next });
    notifyListeners('passwordChanged', 'paw-cover-privacy');
  }

  // --- Stage Coordinate Mapping & Hit Testing (Single Shared ContentRect) ---
  function mapClientToLogicalCat(clientX, clientY) {
    if (!stageCanvas) return null;
    const rect = stageCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    return {
      nx,
      ny,
      inside: nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1,
      x: nx * 360,
      y: ny * 320
    };
  }

  function handleStagePointerClientXY(clientX, clientY) {
    const pt = mapClientToLogicalCat(clientX, clientY);
    if (!pt) return;
    pointerInsideStage = pt.inside;
    pointerGazeX = Math.max(-1, Math.min(1, (pt.nx - 0.5) * 2.2));
    pointerGazeY = Math.max(-1, Math.min(1, (pt.ny - 0.45) * 2.0));

    let zone = 'none';
    if (pt.inside && Renderer && catState && activeResolvedSkin) {
      zone = Renderer.hitTestCat({ x: pt.x, y: pt.y }, activeResolvedSkin, catState) || 'none';
      Renderer.updateTailHover(catState, activeResolvedSkin, { x: pt.x, y: pt.y });
    }
    const catHit = zone === 'head' || zone === 'body';

    if (
      lastHoverPacket.catHit !== catHit ||
      lastHoverPacket.zone !== zone ||
      lastHoverPacket.pointerInsideStage !== pointerInsideStage
    ) {
      lastHoverPacket = { catHit, zone, pointerInsideStage };
      dispatchPluginEvent('mouseHover', {
        pointerInsideStage,
        catHit,
        zone,
        hovering: catHit
      });
    }
  }

  function handleStagePointerLeave() {
    pointerInsideStage = false;
    pointerGazeX = 0;
    pointerGazeY = 0;
    if (lastHoverPacket.catHit || lastHoverPacket.zone !== 'none' || lastHoverPacket.pointerInsideStage) {
      lastHoverPacket = { catHit: false, zone: 'none', pointerInsideStage: false };
      dispatchPluginEvent('mouseHover', {
        pointerInsideStage: false,
        catHit: false,
        zone: 'none',
        hovering: false
      });
    }
  }

  function handleStagePointerDown(e) {
    const pt = mapClientToLogicalCat(e.clientX, e.clientY);
    if (!pt || !pt.inside || !Renderer || !catState || !activeResolvedSkin) return;
    const zone = Renderer.hitTestCat({ x: pt.x, y: pt.y }, activeResolvedSkin, catState) || 'none';
    if (zone === 'keyboard') {
      const nearest = Renderer.findNearestKeycap ? Renderer.findNearestKeycap({ x: pt.x, y: pt.y }, activeResolvedSkin) : null;
      emitSanitizedTypingBeat({
        hand: pt.x < 188 ? 'left' : 'right',
        cap: nearest || null,
        originX: pt.nx,
        originY: pt.ny
      });
    } else if (zone === 'mouse') {
      Renderer.triggerMouseClick(catState, activeResolvedSkin, e.button === 2);
    } else if (zone === 'head') {
      petHeadHold = 0.85;
      spawnStageSparkles(4);
    } else if (zone === 'body') {
      petBodyHold = 0.85;
      spawnStageSparkles(3);
    }
  }

  function spawnStageSparkles(count) {
    if (!catState || prefersReducedMotion()) return;
    if (!catState.sparkles) catState.sparkles = [];
    for (let i = 0; i < count; i++) {
      catState.sparkles.push({
        x: 135 + Math.random() * 90,
        y: 85 + Math.random() * 85,
        vx: (Math.random() - 0.5) * 32,
        vy: -18 - Math.random() * 28,
        size: 3.5 + Math.random() * 4.0,
        age: 0,
        lifetime: 0.55 + Math.random() * 0.35
      });
    }
  }

  // --- dt-Driven 2.5D Cat Stage Animation Loop ---
  function tickStage(nowMs) {
    stageRafId = 0;
    if (!stageActive || document.hidden) return;

    const dt = lastStageFrameMs ? Math.min(0.05, Math.max(0.001, (nowMs - lastStageFrameMs) / 1000)) : 0.016;
    lastStageFrameMs = nowMs;

    if (catState && activeResolvedSkin && stageCtx && stageCanvas) {
      catState.time += dt;
      catState.tailPhase += dt * (mergedVisual.mood === 'excited' ? 3.8 : 2.2);

      // Natural blinking
      if (blinkElapsed < 0) {
        if (catState.time >= nextBlinkAt) {
          blinkElapsed = 0;
        }
        catState.blinkProgress = 0;
      } else {
        blinkElapsed += dt;
        const dur = 0.16;
        if (blinkElapsed >= dur) {
          blinkElapsed = -1;
          nextBlinkAt = catState.time + 2.4 + Math.random() * 3.4;
          catState.blinkProgress = 0;
        } else {
          catState.blinkProgress = Math.sin((blinkElapsed / dur) * Math.PI);
        }
      }

      // Smooth pointer gaze & head tracking
      const lerpRate = 1 - Math.exp(-dt * 9.5);
      const targetYaw = pointerInsideStage ? pointerGazeX * 0.65 : Math.sin(catState.time * 0.65) * 0.06;
      const targetPitch = pointerInsideStage ? pointerGazeY * 0.42 : 0;
      catState.headYaw += (targetYaw - catState.headYaw) * lerpRate;
      catState.headPitch += (targetPitch - catState.headPitch) * lerpRate;
      catState.eyeGazeX += ((pointerInsideStage ? pointerGazeX * 0.85 : 0) - catState.eyeGazeX) * lerpRate;
      catState.eyeGazeY += ((pointerInsideStage ? pointerGazeY * 0.65 : 0) - catState.eyeGazeY) * lerpRate;
      catState.headTilt += ((pointerInsideStage ? pointerGazeX * 0.045 : 0) - catState.headTilt) * lerpRate;

      // Smooth bounce spring (dt-driven!)
      const springK = 220;
      const damp = 16;
      const acc = -springK * bounceOffset - damp * bounceVel;
      bounceVel += acc * dt;
      bounceOffset += bounceVel * dt;
      if (Math.abs(bounceOffset) < 0.05 && Math.abs(bounceVel) < 0.5) {
        bounceOffset = 0;
        bounceVel = 0;
      }
      catState.headOffsetY = bounceOffset * 0.35;
      catState.bodySquash = Math.max(0.92, Math.min(1.08, 1 - bounceOffset * 0.004));

      // Unified 2-forepaw privacy pose arbitration (P0-01)
      const wantCoverPaws = mergedVisual.privacyCover && mergedVisual.privacyStyle !== 'closedEyes';
      const targetCover = wantCoverPaws ? 1 : 0;
      const coverStep = prefersReducedMotion() ? 1 : Math.min(1, dt * 8.5);
      catState.frontPawCoverProgress += (targetCover - catState.frontPawCoverProgress) * coverStep;
      if (Math.abs(catState.frontPawCoverProgress - targetCover) < 0.004) {
        catState.frontPawCoverProgress = targetCover;
      }

      if (wantCoverPaws) {
        catState.frontPawPose = mergedVisual.privacyStyle === 'peek' ? 'peek' : 'cover';
        catState.eyePose = mergedVisual.privacyStyle === 'peek' ? 'peek' : 'normal';
        catState.leftPawActive = false;
        catState.rightPawActive = false;
      } else {
        if (catState.frontPawCoverProgress <= 0.005) {
          catState.frontPawPose = 'keyboard';
        }
        catState.eyePose = (mergedVisual.privacyCover && mergedVisual.privacyStyle === 'closedEyes') ? 'closed' : 'normal';
      }

      // Return typing paws smoothly to rest when idle
      const pawIdle = nowMs - lastTapMs > 190;
      if (pawIdle || wantCoverPaws) {
        catState.leftPawActive = false;
        catState.rightPawActive = false;
      }
      const pawLerp = 1 - Math.exp(-dt * 14);
      if (!catState.leftPawActive) {
        catState.leftPaw.x += (Renderer.LEFT_PAW_REST.x - catState.leftPaw.x) * pawLerp;
        catState.leftPaw.y += (Renderer.LEFT_PAW_REST.y - catState.leftPaw.y) * pawLerp;
      }
      if (!catState.rightPawActive) {
        catState.rightPaw.x += (Renderer.RIGHT_PAW_REST.x - catState.rightPaw.x) * pawLerp;
        catState.rightPaw.y += (Renderer.RIGHT_PAW_REST.y - catState.rightPaw.y) * pawLerp;
      }

      // Mood & petting feedback
      petHeadHold = Math.max(0, petHeadHold - dt);
      petBodyHold = Math.max(0, petBodyHold - dt);
      const targetPetHead = Math.max(petHeadHold > 0 ? 0.72 : 0, mergedVisual.mood === 'happy' ? 0.62 : 0);
      const targetPetBody = petBodyHold > 0 ? 0.65 : 0;
      catState.petHead += (targetPetHead - catState.petHead) * (1 - Math.exp(-dt * 10));
      catState.petBody += (targetPetBody - catState.petBody) * (1 - Math.exp(-dt * 10));
      const targetHunt = mergedVisual.mood === 'excited' ? 0.68 : (mergedVisual.mood === 'focused' ? 0.28 : 0);
      catState.huntIntensity += (targetHunt - catState.huntIntensity) * (1 - Math.exp(-dt * 8));
      catState.earFold += (mergedVisual.earFold - catState.earFold) * (1 - Math.exp(-dt * 10));
      catState.earTwitch *= Math.exp(-dt * 10);

      // Decay key glows & badges/sparkles
      if (catState.keyGlow) {
        for (const k of Object.keys(catState.keyGlow)) {
          catState.keyGlow[k] -= dt * 3.8;
          if (catState.keyGlow[k] <= 0.01) delete catState.keyGlow[k];
        }
      }
      if (catState.floatingBadges && catState.floatingBadges.length) {
        for (let i = catState.floatingBadges.length - 1; i >= 0; i--) {
          const b = catState.floatingBadges[i];
          b.age += dt;
          b.x += (b.vx || 0) * dt;
          b.y += (b.vy || -26) * dt;
          if (b.age >= b.lifetime) catState.floatingBadges.splice(i, 1);
        }
      }
      if (catState.sparkles && catState.sparkles.length) {
        for (let i = catState.sparkles.length - 1; i >= 0; i--) {
          const sp = catState.sparkles[i];
          sp.age += dt;
          sp.x += (sp.vx || 0) * dt;
          sp.y += (sp.vy || 0) * dt;
          if (sp.age >= sp.lifetime) catState.sparkles.splice(i, 1);
        }
      }

      if (typeof Renderer.stepPhysicsExtras === 'function') {
        Renderer.stepPhysicsExtras(catState, activeResolvedSkin, 'idle', dt);
      }

      // Smooth opacity transition for hover-transparent
      const opTau = Math.max(0.03, opacityTransitionMs / 1000);
      currentOpacity += (targetOpacity - currentOpacity) * Math.min(1, dt / (opTau * 0.45));
      if (Math.abs(currentOpacity - targetOpacity) < 0.004) currentOpacity = targetOpacity;

      // Render 2.5D cat
      stageCtx.clearRect(0, 0, stageCanvas.width, stageCanvas.height);
      stageCtx.save();
      stageCtx.globalAlpha = Math.max(0.12, Math.min(1, currentOpacity));
      Renderer.drawScene(stageCtx, activeResolvedSkin, catState, {
        kbTheme: 'classicMilk',
        eyeTheme: activeResolvedSkin.colorpoint ? 'siameseBlue' : 'neonChartreuse'
      });
      stageCtx.restore();
    }

    stageRafId = requestAnimationFrame(tickStage);
  }

  function ensureStageLoop() {
    if (!stageActive || document.hidden || stageRafId) return;
    lastStageFrameMs = 0;
    stageRafId = requestAnimationFrame(tickStage);
  }

  function stopStageLoop() {
    if (stageRafId) {
      cancelAnimationFrame(stageRafId);
      stageRafId = 0;
    }
  }

  // --- Differential Feature Cover Renderer (Real Skins + Proportional Framing + Visual Delta!) ---
  const COVER_SKIN_PROMISES = {};
  function preloadCoverSkins() {
    if (!COVER_SKIN_PROMISES.all) {
      COVER_SKIN_PROMISES.all = Promise.all([
        loadBuiltInSkin('black'),
        loadBuiltInSkin('shorthair')
      ]);
    }
    return COVER_SKIN_PROMISES.all;
  }

  function drawProportionalCatInCover(ctx, skin, st, rect, alpha) {
    // Render into offscreen 360×320 so Renderer's aspect ratio is 100% faithful (never stretched!)
    const off = document.createElement('canvas');
    off.width = 360;
    off.height = 320;
    const octx = off.getContext('2d');
    Renderer.drawScene(octx, skin, st, {
      kbTheme: 'classicMilk',
      eyeTheme: skin.colorpoint ? 'siameseBlue' : 'neonChartreuse'
    });
    ctx.save();
    if (typeof alpha === 'number') ctx.globalAlpha = alpha;
    ctx.drawImage(off, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function renderPluginCoverCanvas(canvas, plugin) {
    if (!canvas || !Renderer || !Spec || !plugin) return;
    const ctx = canvas.getContext('2d');
    const blackSkin = getCachedSkinOrFallback('black');
    const tabbySkin = getCachedSkinOrFallback('shorthair');
    if (!blackSkin) return;

    // Normalize all cover artwork to a crisp logical 360x240 coordinate system (scales identically on catalog & side cards!)
    const W = 360;
    const H = 240;
    ctx.save();
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);

    // Warm studio cream backdrop
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.48, 12, W * 0.5, H * 0.52, W * 0.68);
    bg.addColorStop(0, '#F7F1E7');
    bg.addColorStop(1, '#EBE1D1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Proportional 360:320 cat box centered nicely inside 3:2 cover
    const catH = H * 0.94;
    const catW = catH * (360 / 320);
    const catRect = { x: (W - catW) * 0.5, y: H - catH + 6, w: catW, h: catH };

    const slug = plugin.slug || plugin.id;
    const st = Renderer.createDefaultState();
    st.time = 0.7;
    st.tailPhase = 1.05;

    if (slug === 'skin-swap-theater' && tabbySkin) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W * 0.50, H);
      ctx.clip();
      drawProportionalCatInCover(ctx, blackSkin, st, catRect, 1);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(W * 0.50, 0, W * 0.50, H);
      ctx.clip();
      const st2 = Renderer.createDefaultState();
      st2.time = 1.1;
      st2.tailPhase = 1.3;
      st2.petHead = 0.55;
      drawProportionalCatInCover(ctx, tabbySkin, st2, catRect, 1);
      ctx.restore();

      ctx.save();
      const divX = W * 0.50;
      const g = ctx.createLinearGradient(divX - 18, 0, divX + 18, 0);
      g.addColorStop(0, 'rgba(74,43,29,0)');
      g.addColorStop(0.5, 'rgba(180,83,9,0.22)');
      g.addColorStop(1, 'rgba(74,43,29,0)');
      ctx.fillStyle = g;
      ctx.fillRect(divX - 18, 0, 36, H);

      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(divX, 12);
      ctx.lineTo(divX, H - 12);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#F59E0B';
      for (const [sx, sy, r] of [[divX, H * 0.28, 9], [divX - 15, H * 0.20, 5], [divX + 16, H * 0.40, 5.5]]) {
        ctx.beginPath();
        ctx.moveTo(sx, sy - r);
        ctx.quadraticCurveTo(sx, sy, sx + r, sy);
        ctx.quadraticCurveTo(sx, sy, sx, sy + r);
        ctx.quadraticCurveTo(sx, sy, sx - r, sy);
        ctx.quadraticCurveTo(sx, sy, sx, sy - r);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
      return;
    }

    if (slug === 'paw-cover-privacy') {
      st.frontPawPose = 'cover';
      st.frontPawCoverProgress = 1.0;
      st.earFold = 0.36;
      const liftedRect = { x: catRect.x, y: catRect.y - 12, w: catRect.w, h: catRect.h };
      drawProportionalCatInCover(ctx, blackSkin, st, liftedRect, 1);

      const barW = 204;
      const barH = 28;
      const bx = (W - barW) * 0.5;
      const by = H - barH - 12;
      ctx.save();
      ctx.shadowColor = 'rgba(23,25,30,0.14)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = 'rgba(255,253,249,0.96)';
      roundRect(ctx, bx, by, barW, barH, 9);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#1E5631';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#1E5631';
      roundRect(ctx, bx + 11, by + 11, 10, 8, 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx + 16, by + 11, 3.5, Math.PI, 0);
      ctx.strokeStyle = '#1E5631';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#17191E';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(bx + 36 + i * 16, by + barH * 0.5, 3.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
      return;
    }

    if (slug === 'hover-transparent') {
      drawProportionalCatInCover(ctx, blackSkin, st, catRect, 0.30);

      ctx.save();
      ctx.strokeStyle = 'rgba(180,83,9,0.42)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.52, W * 0.24, H * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const cx = W * 0.56, cy = H * 0.44;
      ctx.shadowColor = 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#17191E';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy + 24);
      ctx.lineTo(cx + 6.2, cy + 18.8);
      ctx.lineTo(cx + 12.0, cy + 27);
      ctx.lineTo(cx + 15.8, cy + 24.5);
      ctx.lineTo(cx + 10.4, cy + 16.5);
      ctx.lineTo(cx + 18.2, cy + 15.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top-left 30% ghost pill (leaves top-right clear for selection checkmark!)
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(23,25,30,0.84)';
      roundRect(ctx, 14, 14, 58, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#FDE68A';
      ctx.font = '700 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('30%', 43, 26.5);
      ctx.restore();
      ctx.restore();
      return;
    }

    if (slug === 'pomodoro-timer') {
      st.headYaw = -0.20;
      drawProportionalCatInCover(ctx, blackSkin, st, { x: catRect.x + 22, y: catRect.y, w: catRect.w, h: catRect.h }, 1);

      // Crisp miniature Pomodoro ring widget floating top-left (leaves top-right checkmark 100% unobstructed!)
      const cw = 108, ch = 52, cx = 14, cy = 14;
      ctx.save();
      ctx.shadowColor = 'rgba(23,25,30,0.14)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = 'rgba(255,253,249,0.96)';
      roundRect(ctx, cx, cy, cw, ch, 12);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(180,83,9,0.28)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      const rx = cx + 22, ry = cy + ch * 0.5, rr = 13;
      ctx.strokeStyle = 'rgba(23,25,30,0.10)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#B45309';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(rx, ry, rr, -Math.PI * 0.5, Math.PI * 0.92);
      ctx.stroke();

      ctx.fillStyle = '#17191E';
      ctx.font = '800 15px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('25:00', cx + 43, cy + 22);
      ctx.fillStyle = '#B45309';
      ctx.font = '700 9.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(isEn() ? 'FOCUS' : '专注中', cx + 43, cy + 38);
      ctx.restore();
      ctx.restore();
      return;
    }

    if (slug === 'caps-lock-indicator') {
      st.headYaw = -0.18;
      drawProportionalCatInCover(ctx, blackSkin, st, { x: catRect.x + 12, y: catRect.y, w: catRect.w, h: catRect.h }, 1);

      const kx = 14, ky = 14, kw = 92, kh = 32;
      ctx.save();
      ctx.shadowColor = 'rgba(217,119,6,0.32)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#FFF7ED';
      roundRect(ctx, kx, ky, kw, kh, 10);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.arc(kx + 15, ky + kh * 0.5, 4.0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#17191E';
      ctx.font = '800 12.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('⇪ CAPS', kx + 26, ky + kh * 0.5 + 0.5);
      ctx.restore();
      ctx.restore();
      return;
    }

    if (slug === 'typing-combo-fx') {
      st.leftPaw = { x: 152, y: 256 };
      st.leftPawActive = true;
      st.keyGlow = { F: 0.9, G: 0.65, D: 0.55 };
      st.huntIntensity = 0.45;
      drawProportionalCatInCover(ctx, blackSkin, st, catRect, 1);

      ctx.save();
      const sparks = [
        [W * 0.34, H * 0.64, 7.2, '#F59E0B'],
        [W * 0.44, H * 0.52, 5.6, '#FDE047'],
        [W * 0.56, H * 0.58, 8.0, '#F59E0B'],
        [W * 0.67, H * 0.65, 5.2, '#FB923C'],
        [W * 0.39, H * 0.72, 4.4, '#FEF08A'],
        [W * 0.62, H * 0.50, 4.8, '#FDE047']
      ];
      for (const [sx, sy, r, col] of sparks) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(sx, sy - r);
        ctx.quadraticCurveTo(sx, sy, sx + r, sy);
        ctx.quadraticCurveTo(sx, sy, sx, sy + r);
        ctx.quadraticCurveTo(sx, sy, sx - r, sy);
        ctx.quadraticCurveTo(sx, sy, sx, sy - r);
        ctx.fill();
      }
      // Sleek combo pill top-left (leaves top-right checkmark clear!)
      const pw = 92, ph = 32, px = 14, py = 14;
      ctx.fillStyle = 'rgba(23,25,30,0.88)';
      roundRect(ctx, px, py, pw, ph, 11);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251,191,36,0.7)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.font = '900 15px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('24', px + 11, py + ph * 0.5 + 0.5);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 9.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(isEn() ? 'COMBO' : '连击', px + 36, py + ph * 0.5 + 0.5);
      ctx.restore();
      ctx.restore();
      return;
    }

    const isDesktopOnly = Boolean(plugin.webPreview && plugin.webPreview.supported === false);
    drawProportionalCatInCover(ctx, blackSkin, st, catRect, isDesktopOnly ? 0.88 : 1);

    if (isDesktopOnly) {
      ctx.save();
      const icons = [
        { x: 14, y: 14, bg: '#1E293B', fg: '#38BDF8', txt: '</>' },
        { x: 46, y: 14, bg: '#3B1D38', fg: '#F472B6', txt: '✦' },
        { x: 78, y: 14, bg: '#143326', fg: '#34D399', txt: '♪' }
      ];
      for (const ic of icons) {
        ctx.fillStyle = ic.bg;
        roundRect(ctx, ic.x, ic.y, 26, 26, 7);
        ctx.fill();
        ctx.fillStyle = ic.fg;
        ctx.font = '800 10px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ic.txt, ic.x + 13, ic.y + 13.5);
      }
      // Desktop-only pill at bottom-right (leaves top-right checkmark clear!)
      const tagText = isEn() ? 'Desktop Only' : '仅桌面端';
      ctx.font = '700 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
      const tw = ctx.measureText(tagText).width + 18;
      ctx.fillStyle = 'rgba(23,25,30,0.80)';
      roundRect(ctx, W - tw - 12, H - 34, tw, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, W - tw * 0.5 - 12, H - 22.5);
      ctx.restore();
    }
    ctx.restore();
  }

  // --- Package Existing Plugin for Download (Fails loudly on missing/failed entry! P1-14) ---
  async function packageKuroplugin(manifest) {
    if (!manifest || !manifest.id) return;
    const supportsWeb = !(manifest.webPreview && manifest.webPreview.supported === false);
    let pluginHtml = '';
    if (manifest.entryPath) {
      try {
        const res = await fetch(manifest.entryPath, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        pluginHtml = await res.text();
        if (supportsWeb && !pluginHtml.trim()) {
          throw new Error('Empty entry file');
        }
      } catch (err) {
        showToast(tr(
          `下载失败：无法读取插件入口文件（${err && err.message ? err.message : '网络错误'}），请重试`,
          `Download failed: could not fetch plugin entry (${err && err.message ? err.message : 'network error'})`
        ));
        return;
      }
    } else if (supportsWeb) {
      showToast(tr('下载失败：插件缺少入口文件声明', 'Download failed: missing entry file path'));
      return;
    }

    const cleanManifest = {
      formatVersion: 1,
      id: manifest.id,
      name: manifest.name,
      nameEn: manifest.nameEn,
      version: manifest.version,
      author: manifest.author,
      authorUrl: manifest.authorUrl || '',
      category: manifest.category,
      description: manifest.description,
      descriptionEn: manifest.descriptionEn,
      tags: manifest.tags || [],
      tagsEn: manifest.tagsEn || manifest.tags || [],
      permissions: manifest.permissions || [],
      interactiveOverlay: Boolean(manifest.interactiveOverlay),
      defaultConfig: manifest.defaultConfig || {},
      settingsSchema: manifest.settingsSchema || [],
      webPreview: manifest.webPreview || { supported: true },
      entry: manifest.entry || 'plugin.html',
      createdAt: manifest.createdAt || new Date().toISOString().slice(0, 10)
    };

    const bundle = {
      format: 'kuroplugin',
      formatVersion: 1,
      packageType: supportsWeb ? 'web-and-desktop' : 'desktop-example',
      manifest: cleanManifest,
      pluginHtml,
      files: pluginHtml ? { 'plugin.html': pluginHtml } : {},
      exportedAt: new Date().toISOString()
    };

    const blob = new Blob([JSON.stringify(bundle, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${manifest.id}.kuroplugin`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(tr(`已下载 ${manifest.id}.kuroplugin`, `Downloaded ${manifest.id}.kuroplugin`));
  }

  // --- Stage Lifecycle & Global Event Bindings ---
  const IGNORED_TYPING_KEYS = new Set([
    'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'NumLock', 'ScrollLock', 'Pause'
  ]);

  function isEditableTarget(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(el.isContentEditable);
  }

  function hasBlockingModalOpen() {
    for (const id of ['plugins-catalog-overlay', 'plugin-spec-modal', 'plugin-submit-modal', 'changelog-modal']) {
      const el = document.getElementById(id);
      if (el && !el.hidden) return true;
    }
    return false;
  }

  function onDocumentKeyDownCapture(e) {
    if (!stageActive) return;
    // Always sample CapsLock in capture phase BEFORE editing/modifier filters (P1-08)!
    sampleCapsLockEvent(e);

    if (hasBlockingModalOpen()) return;
    if (e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (IGNORED_TYPING_KEYS.has(e.key)) return;

    // Privacy guarantee: never dispatch typingBeat to plugins while password experience box is focused
    if (passwordBoxActive || (e.target && e.target.id === 'pstage-password-input')) {
      emitSanitizedTypingBeat({ suppressKeyLabel: true, fromPasswordInput: true });
      return;
    }
    if (isEditableTarget(e.target)) return;

    const mappedCap = Renderer && typeof Renderer.mapKeyboardEventToCap === 'function'
      ? Renderer.mapKeyboardEventToCap(e)
      : null;
    emitSanitizedTypingBeat({ cap: mappedCap });
  }

  function onDocumentKeyUpCapture(e) {
    if (!stageActive) return;
    sampleCapsLockEvent(e);
  }

  let bindingsReady = false;
  function initStageDom() {
    stageCanvas = document.getElementById('plugins-stage-canvas');
    stageBox = document.getElementById('plugins-stage-box');
    overlayStack = document.getElementById('plugins-overlay-stack');
    if (stageCanvas) {
      stageCtx = stageCanvas.getContext('2d');
    }

    if (bindingsReady) return;
    bindingsReady = true;

    window.addEventListener('message', handleSandboxMessage);
    document.addEventListener('keydown', onDocumentKeyDownCapture, true);
    document.addEventListener('keyup', onDocumentKeyUpCapture, true);

    window.addEventListener('blur', () => {
      if (stageActive) handleStagePointerLeave();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopStageLoop();
      } else if (stageActive) {
        const pomo = sessionsBySlug.get('pomodoro-timer');
        if (pomo && pomo.status === 'live') {
          if (settlePomodoro(pomo, Date.now(), true)) {
            pomo.revision += 1;
            savePersistedPluginState(pomo.slug, pomo.config, pomo.runtime);
            broadcastStateSync(pomo, 'visibility', false);
            notifyListeners('runtimeUpdated', pomo.slug);
          }
        }
        ensureStageLoop();
      }
    });

    window.addEventListener('kurocat:langchange', () => {
      broadcastLocaleChange();
      notifyListeners('localeChanged', '');
    });

    if (stageBox) {
      stageBox.addEventListener('pointermove', (e) => {
        if (!stageActive) return;
        handleStagePointerClientXY(e.clientX, e.clientY);
      });
      stageBox.addEventListener('pointerleave', () => {
        if (stageActive) handleStagePointerLeave();
      });
      stageBox.addEventListener('pointerdown', (e) => {
        if (!stageActive) return;
        // Ignore clicks on contextual stage controls
        if (e.target && e.target.closest && e.target.closest('.pstage-context-bar, .pstage-reason-card')) return;
        handleStagePointerDown(e);
      });
    }
  }

  async function startStage() {
    initStageDom();
    stageActive = true;
    if (!catState && Renderer) catState = Renderer.createDefaultState();
    if (!activeResolvedSkin) {
      activeResolvedSkin = getCachedSkinOrFallback(activeSkinId);
      loadBuiltInSkin(activeSkinId).then((res) => {
        if (res && activeSkinId === 'black') activeResolvedSkin = res;
      });
    }
    preloadCoverSkins();
    ensureStageLoop();
  }

  function stopStage() {
    stageActive = false;
    stopStageLoop();
    handleStagePointerLeave();
    unmountAllPlugins();
  }

  window.KuroPluginViewer = {
    CATEGORY_META,
    PERMISSION_META,
    NATIVE_CAP_META,
    BUILTIN_SKINS,
    startStage,
    stopStage,
    mountPlugin,
    unmountPlugin,
    unmountAllPlugins,
    updatePluginConfig,
    resetPluginConfig,
    selectStageSkin,
    getActiveSkinId: () => activeSkinId,
    getActiveSessions: () => Array.from(sessionsBySlug.values()),
    getSession: (slug) => sessionsBySlug.get(slug) || null,
    isMounted: (slug) => {
      const s = sessionsBySlug.get(slug);
      return Boolean(s && s.status === 'live');
    },
    getSessionStatus: (slug) => {
      const s = sessionsBySlug.get(slug);
      return s ? s.status : 'none';
    },
    getCanonicalConfig,
    setPasswordExperienceActive,
    setCapsDemoState,
    getEffectiveCapsState,
    renderPluginCoverCanvas,
    preloadCoverSkins,
    packageKuroplugin,
    onStateChange,
    relayoutInteractiveOverlays,
    // Backward-compatible helpers
    isOpen: () => sessionsBySlug.size > 0,
    close: () => unmountAllPlugins(),
    open: (manifest) => mountPlugin(manifest)
  };
})();
