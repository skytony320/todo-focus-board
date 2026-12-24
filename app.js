/* To-Do Focus Board - Main Logic & Google Tasks GAS Sync (Strict ES5 for Legacy iPad Safari) */
(function () {
  'use strict';

  var CFG = window.TODO_CONFIG;
  var WEEKDAY_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  var THEME_STORAGE_KEY = 'todo_board_theme_mode';
  var CONN_STORAGE_KEY = 'todo_board_gas_cfg';
  var DEMO_STORAGE_KEY = 'todo_board_demo_tasks_v1';
  var PIXEL_SHIFT_OFFSETS = [
    [0, 0], [1, 0], [1, 1], [0, 1],
    [-1, 1], [-1, 0], [-1, -1], [0, -1]
  ];

  var URGENCY_META = {
    red: { rank: 0, label: '緊急', tagPrefix: '[P0]', badgeClass: 'badge-red', dotClass: 'dot-red' },
    orange: { rank: 1, label: '重要', tagPrefix: '[P1]', badgeClass: 'badge-orange', dotClass: 'dot-orange' },
    green: { rank: 2, label: '一般', tagPrefix: '[P2]', badgeClass: 'badge-green', dotClass: 'dot-green' },
    gray: { rank: 3, label: '低優先', tagPrefix: '[P3]', badgeClass: 'badge-gray', dotClass: 'dot-gray' }
  };

  var dom = {};
  var jsonpCounter = 0;

  var state = {
    themePref: 'auto',
    pageLoadedAt: new Date().getTime(),
    reloadedForDate: '',
    pixelShiftIdx: 0,
    isOffline: (typeof navigator !== 'undefined' && navigator.onLine === false),
    isSyncing: false,
    recentView: 'done', /* 'done' | 'backlog' */
    selectedAddUrgency: 'red',
    conn: {
      gasUrl: '',
      token: '',
      listId: 'ALL'
    },
    lists: [],
    rawTasks: [],
    currentHeroTask: null,
    lastSyncText: '',
    timers: {
      clock: null,
      sync: null,
      pixelShift: null
    }
  };

  /* -------------------- Utilities -------------------- */
  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(el, text) {
    if (el && el.textContent !== text) {
      el.textContent = text;
    }
  }

  function clearChildren(el) {
    if (!el) {
      return;
    }
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function addClass(el, cls) {
    if (!el || !cls) {
      return;
    }
    var cur = el.className || '';
    var parts = cur.split(/\s+/);
    var i;
    for (i = 0; i < parts.length; i++) {
      if (parts[i] === cls) {
        return;
      }
    }
    el.className = (cur ? cur + ' ' : '') + cls;
  }

  function removeClass(el, cls) {
    if (!el || !cls) {
      return;
    }
    var parts = (el.className || '').split(/\s+/);
    var out = [];
    var i;
    for (i = 0; i < parts.length; i++) {
      if (parts[i] && parts[i] !== cls) {
        out.push(parts[i]);
      }
    }
    el.className = out.join(' ');
  }

  function getHktNow() {
    var offsetMs = CFG.TIMEZONE_OFFSET_HOURS * 3600000;
    var d = new Date(new Date().getTime() + offsetMs);
    var year = d.getUTCFullYear();
    var month = d.getUTCMonth() + 1;
    var day = d.getUTCDate();
    var weekday = d.getUTCDay();
    var hour = d.getUTCHours();
    var minute = d.getUTCMinutes();
    var second = d.getUTCSeconds();
    return {
      year: year,
      month: month,
      day: day,
      weekday: weekday,
      hour: hour,
      minute: minute,
      second: second,
      dateKey: year + '-' + pad2(month) + '-' + pad2(day),
      totalMinutes: hour * 60 + minute,
      totalSeconds: hour * 3600 + minute * 60 + second
    };
  }

  function dateKeyToUtcDay(dateKey) {
    if (!dateKey) {
      return null;
    }
    var m = String(dateKey).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) {
      return null;
    }
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10) - 1;
    var d = parseInt(m[3], 10);
    return Math.floor(Date.UTC(y, mo, d) / 86400000);
  }

  function offsetDateKey(baseDateKey, offsetDays) {
    var dayNum = dateKeyToUtcDay(baseDateKey);
    var d = new Date((dayNum + offsetDays) * 86400000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function isoToHktDateKey(isoStr) {
    if (!isoStr || typeof isoStr !== 'string') {
      return '';
    }
    var parsed = Date.parse(isoStr);
    if (isNaN(parsed)) {
      return '';
    }
    var d = new Date(parsed + CFG.TIMEZONE_OFFSET_HOURS * 3600000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function dueDateKey(dueStr) {
    if (!dueStr || typeof dueStr !== 'string') {
      return '';
    }
    var m = dueStr.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  }

  function trimStr(s) {
    if (typeof s !== 'string') {
      return '';
    }
    return s.replace(/^\s+|\s+$/g, '');
  }

  function cloneArray(arr) {
    var out = [];
    var i, item, copy, k;
    for (i = 0; i < arr.length; i++) {
      item = arr[i];
      copy = {};
      for (k in item) {
        if (Object.prototype.hasOwnProperty.call(item, k)) {
          copy[k] = item[k];
        }
      }
      out.push(copy);
    }
    return out;
  }

  function applyPixelShift() {
    if (!dom.board) {
      return;
    }
    state.pixelShiftIdx = (state.pixelShiftIdx + 1) % PIXEL_SHIFT_OFFSETS.length;
    var pair = PIXEL_SHIFT_OFFSETS[state.pixelShiftIdx];
    var tx = 'translate3d(' + pair[0] + 'px, ' + pair[1] + 'px, 0)';
    dom.board.style.webkitTransform = tx;
    dom.board.style.transform = tx;
  }

  /* -------------------- Storage & Connection Config -------------------- */
  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function writeStorage(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (e) {
      /* Ignore storage quota or private mode issues */
    }
  }

  function isConnected() {
    return Boolean(trimStr(state.conn.gasUrl));
  }

  function parseQueryString(raw) {
    if (!raw || raw.length < 2) {
      return null;
    }
    var q = (raw.charAt(0) === '#' || raw.charAt(0) === '?') ? raw.slice(1) : raw;
    var pairs = q.split('&');
    var out = {};
    var found = false;
    var i, kv, k, v;
    for (i = 0; i < pairs.length; i++) {
      if (!pairs[i]) {
        continue;
      }
      kv = pairs[i].split('=');
      k = decodeURIComponent(kv[0] || '');
      v = decodeURIComponent((kv.slice(1).join('=')) || '');
      if (k === 'gasUrl' || k === 'token' || k === 'listId') {
        out[k] = v;
        found = true;
      }
    }
    return found ? out : null;
  }

  function parseUrlConfigParams() {
    var fromHash = parseQueryString(window.location.hash || '');
    if (fromHash) {
      return fromHash;
    }
    return parseQueryString(window.location.search || '');
  }

  function applyUrlConfigIfPresent() {
    var urlCfg = parseUrlConfigParams();
    if (!urlCfg) {
      return false;
    }
    if (urlCfg.gasUrl) {
      state.conn.gasUrl = trimStr(urlCfg.gasUrl);
    }
    if (typeof urlCfg.token === 'string') {
      state.conn.token = trimStr(urlCfg.token);
    }
    if (urlCfg.listId) {
      state.conn.listId = trimStr(urlCfg.listId);
    }
    saveConnectionConfig();
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, document.title, window.location.pathname);
      } else {
        window.location.hash = '';
      }
    } catch (e2) {
      /* Ignore history API issues */
    }
    return true;
  }

  function loadConnectionConfig() {
    state.conn.gasUrl = CFG.DEFAULT_GAS_URL || '';
    state.conn.token = CFG.DEFAULT_API_TOKEN || '';
    state.conn.listId = CFG.DEFAULT_LIST_ID || 'ALL';

    var saved = readStorage(CONN_STORAGE_KEY);
    if (saved) {
      try {
        var parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.gasUrl === 'string') {
            state.conn.gasUrl = parsed.gasUrl;
          }
          if (typeof parsed.token === 'string') {
            state.conn.token = parsed.token;
          }
          if (typeof parsed.listId === 'string' && parsed.listId) {
            state.conn.listId = parsed.listId;
          }
        }
      } catch (e) {
        /* Ignore malformed JSON */
      }
    }

    applyUrlConfigIfPresent();
  }

  function saveConnectionConfig() {
    writeStorage(CONN_STORAGE_KEY, JSON.stringify(state.conn));
  }

  function buildDemoTasks() {
    var todayKey = getHktNow().dateKey;
    var nowMs = new Date().getTime();
    var out = [];
    var i, src, item;
    for (i = 0; i < CFG.DEMO_TASKS.length; i++) {
      src = CFG.DEMO_TASKS[i];
      item = {
        id: src.id,
        listId: src.listId,
        listTitle: src.listTitle,
        parent: src.parent || '',
        title: src.title,
        notes: src.notes || '',
        status: src.status || 'needsAction',
        position: src.position || ('000' + i)
      };
      if (typeof src.dueOffsetDays === 'number') {
        item.due = offsetDateKey(todayKey, src.dueOffsetDays) + 'T00:00:00.000Z';
      }
      if (typeof src.completedHoursAgo === 'number') {
        item.completed = new Date(nowMs - src.completedHoursAgo * 3600000).toISOString();
      }
      out.push(item);
    }
    return out;
  }

  function loadDemoData(forceReset) {
    state.lists = cloneArray(CFG.DEMO_LISTS);
    if (!forceReset) {
      var stored = readStorage(DEMO_STORAGE_KEY);
      if (stored) {
        try {
          var parsed = JSON.parse(stored);
          if (parsed && parsed.length >= 0) {
            state.rawTasks = parsed;
            return;
          }
        } catch (e) {
          /* Fallback to fresh demo seed */
        }
      }
    }
    state.rawTasks = buildDemoTasks();
    saveDemoData();
  }

  function saveDemoData() {
    writeStorage(DEMO_STORAGE_KEY, JSON.stringify(state.rawTasks));
  }

  /* -------------------- Theme Controller -------------------- */
  function isDarkActive() {
    return (document.body.className || '').indexOf('theme-dark') !== -1;
  }

  function setDarkActive(dark) {
    if (dark) {
      document.body.className = 'theme-dark';
      setText(dom.themeLabelFull, '◐ 夜間 · 切換日間');
      setText(dom.themeLabelShort, '◐ 日間');
    } else {
      document.body.className = '';
      setText(dom.themeLabelFull, '◐ 日夜模式');
      setText(dom.themeLabelShort, '◐ 日夜');
    }
  }

  function applyAutoThemeIfNeeded(now) {
    if (state.themePref !== 'auto') {
      return;
    }
    var shouldDark = now.totalMinutes >= CFG.AUTO_NIGHT_START || now.totalMinutes < CFG.AUTO_NIGHT_END;
    if (shouldDark !== isDarkActive()) {
      setDarkActive(shouldDark);
    }
  }

  function initTheme() {
    var saved = readStorage(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'auto') {
      state.themePref = saved;
    } else {
      state.themePref = 'auto';
    }
    if (state.themePref === 'dark') {
      setDarkActive(true);
    } else if (state.themePref === 'light') {
      setDarkActive(false);
    } else {
      applyAutoThemeIfNeeded(getHktNow());
    }
  }

  function toggleTheme() {
    var nextDark = !isDarkActive();
    state.themePref = nextDark ? 'dark' : 'light';
    writeStorage(THEME_STORAGE_KEY, state.themePref);
    setDarkActive(nextDark);
  }

  /* -------------------- Clock -------------------- */
  function updateClock() {
    var now = getHktNow();
    var holidayName = CFG.HK_HOLIDAYS[now.dateKey] || '';
    var isWeekend = now.weekday === 0 || now.weekday === 6;

    if (
      now.hour === CFG.AUTO_RELOAD_HOUR &&
      now.minute === CFG.AUTO_RELOAD_MINUTE &&
      now.second === 0 &&
      state.reloadedForDate !== now.dateKey &&
      new Date().getTime() - state.pageLoadedAt > 60000
    ) {
      state.reloadedForDate = now.dateKey;
      window.location.reload();
      return;
    }

    applyAutoThemeIfNeeded(now);

    setText(dom.clockDate, pad2(now.month) + ' / ' + pad2(now.day) + ' ' + WEEKDAY_NAMES[now.weekday]);
    setText(dom.clockTime, pad2(now.hour) + ':' + pad2(now.minute) + ':' + pad2(now.second));
    if (holidayName) {
      setText(dom.clockService, holidayName + '（公眾假期）');
    } else if (isWeekend) {
      setText(dom.clockService, '週末休息日');
    } else {
      setText(dom.clockService, '工作日 · 專注推進');
    }
  }

  /* -------------------- Urgency Classification & Sorting -------------------- */
  function detectManualUrgency(title, notes) {
    var combined = (title || '') + ' ' + (notes || '');
    var lower = combined.toLowerCase();

    if (
      /\[(p0|紅|red|urgent|緊急)\]/i.test(combined) ||
      /(^|\s)!!!($|\s)/.test(combined) ||
      lower.indexOf('#緊急') !== -1 ||
      lower.indexOf('#urgent') !== -1
    ) {
      return 'red';
    }
    if (
      /\[(p1|橙|orange|high|重要)\]/i.test(combined) ||
      /(^|\s)!!($|\s)/.test(combined) ||
      lower.indexOf('#重要') !== -1 ||
      lower.indexOf('#high') !== -1
    ) {
      return 'orange';
    }
    if (
      /\[(p2|綠|green|normal|一般)\]/i.test(combined) ||
      /(^|\s)!($|\s)/.test(combined) ||
      lower.indexOf('#一般') !== -1 ||
      lower.indexOf('#normal') !== -1
    ) {
      return 'green';
    }
    if (
      /\[(p3|灰|gray|grey|low|低優先)\]/i.test(combined) ||
      lower.indexOf('#低優先') !== -1 ||
      lower.indexOf('#low') !== -1
    ) {
      return 'gray';
    }
    return '';
  }

  function cleanDisplayTitle(title) {
    var t = title || '';
    t = t.replace(/^\s*\[(p[0-3]|紅|橙|綠|灰|red|orange|green|gray|grey|urgent|high|normal|low|緊急|重要|一般|低優先)\]\s*/i, '');
    t = t.replace(/\s*\[(p[0-3]|紅|橙|綠|灰|red|orange|green|gray|grey|urgent|high|normal|low|緊急|重要|一般|低優先)\]\s*/ig, ' ');
    t = t.replace(/(^|\s)(!!!|!!|!)(?=\s|$)/g, ' ');
    t = t.replace(/\s{2,}/g, ' ');
    t = trimStr(t);
    return t || title || '（無標題）';
  }

  function formatDueInfo(diffDays, dKey) {
    if (diffDays === null) {
      return { text: '未設截止日期', shortText: '無期限', isOverdue: false };
    }
    var mmdd = dKey.slice(5).replace('-', '/');
    if (diffDays < 0) {
      var over = -diffDays;
      return {
        text: '已逾期 ' + over + ' 天（' + mmdd + '）',
        shortText: '逾期 ' + over + ' 天',
        isOverdue: true
      };
    }
    if (diffDays === 0) {
      var now = getHktNow();
      var remMins = (24 * 60) - now.totalMinutes;
      var remH = Math.floor(remMins / 60);
      var remM = remMins % 60;
      var cd = remH > 0 ? ('距今日結束 ' + remH + ' 小時 ' + remM + ' 分') : ('距今日結束 ' + remM + ' 分鐘');
      return {
        text: '今日到期 · ' + cd,
        shortText: '今日到期',
        isOverdue: false
      };
    }
    if (diffDays === 1) {
      return { text: '明日到期（' + mmdd + '）', shortText: '明日', isOverdue: false };
    }
    return {
      text: diffDays + ' 天後到期（' + mmdd + '）',
      shortText: diffDays + ' 天後',
      isOverdue: false
    };
  }

  function classifyTask(raw, todayDayNum) {
    var dKey = dueDateKey(raw.due);
    var taskDayNum = dateKeyToUtcDay(dKey);
    var diffDays = taskDayNum !== null ? (taskDayNum - todayDayNum) : null;
    var manual = detectManualUrgency(raw.title, raw.notes);
    var level = manual;

    if (!level) {
      if (diffDays !== null && diffDays <= 0) {
        level = 'red';
      } else if (diffDays !== null && diffDays <= 3) {
        level = 'orange';
      } else if (diffDays !== null && diffDays <= 7) {
        level = 'green';
      } else {
        level = 'gray';
      }
    }

    var meta = URGENCY_META[level] || URGENCY_META.gray;
    var dueInfo = formatDueInfo(diffDays, dKey);

    return {
      id: raw.id,
      listId: raw.listId || '',
      listTitle: raw.listTitle || '',
      parent: raw.parent || '',
      title: raw.title || '',
      displayTitle: cleanDisplayTitle(raw.title),
      notes: trimStr(raw.notes || ''),
      status: raw.status || 'needsAction',
      completed: raw.completed || '',
      dueKey: dKey,
      diffDays: diffDays,
      position: raw.position || '',
      level: level,
      rank: meta.rank,
      urgencyLabel: meta.label,
      badgeClass: meta.badgeClass,
      dotClass: meta.dotClass,
      isOverdue: dueInfo.isOverdue,
      dueText: dueInfo.text,
      dueShort: dueInfo.shortText,
      subtasks: []
    };
  }

  function buildBoardModel() {
    var now = getHktNow();
    var todayDayNum = dateKeyToUtcDay(now.dateKey);
    var filterList = state.conn.listId || 'ALL';
    var byIdMap = {};
    var allItems = [];
    var i, raw, item;

    for (i = 0; i < state.rawTasks.length; i++) {
      raw = state.rawTasks[i];
      if (!raw || !raw.id) {
        continue;
      }
      if (isConnected() && filterList !== 'ALL' && raw.listId && raw.listId !== filterList) {
        continue;
      }
      item = classifyTask(raw, todayDayNum);
      allItems.push(item);
      byIdMap[item.id] = item;
    }

    var topActive = [];
    var completedToday = [];
    for (i = 0; i < allItems.length; i++) {
      item = allItems[i];
      if (item.parent && byIdMap[item.parent]) {
        byIdMap[item.parent].subtasks.push(item);
        continue;
      }
      if (item.status === 'completed') {
        var compKey = isoToHktDateKey(item.completed);
        if (!compKey || compKey === now.dateKey) {
          completedToday.push(item);
        }
      } else {
        topActive.push(item);
      }
    }

    topActive.sort(function (a, b) {
      if (a.rank !== b.rank) {
        return a.rank - b.rank;
      }
      if (a.isOverdue !== b.isOverdue) {
        return a.isOverdue ? -1 : 1;
      }
      var aHasDue = a.diffDays !== null;
      var bHasDue = b.diffDays !== null;
      if (aHasDue !== bHasDue) {
        return aHasDue ? -1 : 1;
      }
      if (aHasDue && bHasDue && a.diffDays !== b.diffDays) {
        return a.diffDays - b.diffDays;
      }
      if (a.position < b.position) {
        return -1;
      }
      if (a.position > b.position) {
        return 1;
      }
      return 0;
    });

    completedToday.sort(function (a, b) {
      if (a.completed > b.completed) {
        return -1;
      }
      if (a.completed < b.completed) {
        return 1;
      }
      return 0;
    });

    var counts = { red: 0, orange: 0, green: 0, gray: 0 };
    for (i = 0; i < topActive.length; i++) {
      counts[topActive[i].level]++;
    }

    return {
      active: topActive,
      completedToday: completedToday,
      counts: counts,
      totalToday: topActive.length + completedToday.length
    };
  }

  /* -------------------- Rendering -------------------- */
  function renderHeaderSubtitle() {
    if (isConnected()) {
      setText(dom.siteSubtitle, 'iPad 舊機專用版 · GOOGLE TASKS 即時同步');
    } else {
      setText(dom.siteSubtitle, '示例模式 · 點擊「連接」同步 GOOGLE TASKS');
    }
  }

  function renderStatusBar() {
    if (state.isOffline) {
      dom.statusBar.className = 'status-bar is-offline';
      setText(dom.lastUpdated, '離線中 · 暫時無法同步 Google Tasks');
      return;
    }
    dom.statusBar.className = 'status-bar';
    if (state.lastSyncText) {
      setText(dom.lastUpdated, state.lastSyncText);
    } else if (isConnected()) {
      setText(dom.lastUpdated, '準備同步 Google Tasks…（點擊可手動更新）');
    } else {
      setText(dom.lastUpdated, '示例模式 · 點擊右上角「連接」設定 Google Tasks');
    }
  }

  function makeCheckButton(task, isSmall, isChecked) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'task-check-btn' + (isSmall ? ' is-sm' : '') + (isChecked ? ' is-checked' : '');
    btn.setAttribute('aria-label', isChecked ? ('恢復任務：' + task.displayTitle) : ('完成任務：' + task.displayTitle));
    btn.textContent = isChecked ? '✓' : '';
    btn.onclick = function (ev) {
      if (ev && ev.stopPropagation) {
        ev.stopPropagation();
      }
      toggleTaskStatus(task.id, task.listId, isChecked ? 'needsAction' : 'completed');
    };
    return btn;
  }

  function renderHero(hero, activeList) {
    if (!hero) {
      state.currentHeroTask = null;
      dom.cardHero.className = 'card card-hero u-done';
      dom.heroUrgencyBadge.className = 'badge badge-done';
      setText(dom.heroUrgencyBadge, '全部清零');
      addClass(dom.heroListBadge, 'is-hidden');
      addClass(dom.heroCompleteBtn, 'is-hidden');
      dom.heroTitle.className = 'hero-title is-title-short';
      setText(dom.heroTitle, '今日所有待辦已清空');
      setText(dom.heroDue, '做得好！可按右上角「＋ 新增」安排下一步任務');
      addClass(dom.heroNotes, 'is-hidden');
      clearChildren(dom.heroFooterContent);
      var emptyMsg = document.createElement('span');
      emptyMsg.className = 'hero-footer-empty';
      emptyMsg.textContent = '已完成今日焦點清單';
      dom.heroFooterContent.appendChild(emptyMsg);
      setText(dom.heroSource, isConnected() ? 'Google Tasks' : '示例模式');
      return;
    }

    state.currentHeroTask = hero;
    dom.cardHero.className = 'card card-hero u-' + hero.level;
    dom.heroUrgencyBadge.className = 'badge ' + hero.badgeClass;
    setText(dom.heroUrgencyBadge, hero.urgencyLabel + ' · ' + hero.dueShort);

    if (hero.listTitle) {
      setText(dom.heroListBadge, hero.listTitle);
      removeClass(dom.heroListBadge, 'is-hidden');
    } else {
      addClass(dom.heroListBadge, 'is-hidden');
    }
    removeClass(dom.heroCompleteBtn, 'is-hidden');

    var tLen = hero.displayTitle.length;
    if (tLen <= 14) {
      dom.heroTitle.className = 'hero-title is-title-short';
    } else if (tLen <= 28) {
      dom.heroTitle.className = 'hero-title is-title-med';
    } else {
      dom.heroTitle.className = 'hero-title is-title-long';
    }
    setText(dom.heroTitle, hero.displayTitle);
    setText(dom.heroDue, hero.dueText);

    if (hero.notes) {
      setText(dom.heroNotes, hero.notes);
      removeClass(dom.heroNotes, 'is-hidden');
    } else {
      addClass(dom.heroNotes, 'is-hidden');
    }

    clearChildren(dom.heroFooterContent);
    if (hero.subtasks && hero.subtasks.length > 0) {
      var sIdx, sub, chip, chk, lbl;
      for (sIdx = 0; sIdx < hero.subtasks.length && sIdx < 4; sIdx++) {
        sub = hero.subtasks[sIdx];
        chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'subtask-chip' + (sub.status === 'completed' ? ' is-done' : '');
        chk = document.createElement('span');
        chk.className = 'subtask-check';
        chk.textContent = sub.status === 'completed' ? '✓' : '';
        lbl = document.createElement('span');
        lbl.className = 'subtask-label';
        lbl.textContent = sub.displayTitle;
        chip.appendChild(chk);
        chip.appendChild(lbl);
        (function (subTask) {
          chip.onclick = function () {
            toggleTaskStatus(subTask.id, subTask.listId, subTask.status === 'completed' ? 'needsAction' : 'completed');
          };
        })(sub);
        dom.heroFooterContent.appendChild(chip);
      }
      setText(dom.heroSource, '點擊子任務即可打勾');
    } else {
      var preview = [];
      var pIdx;
      for (pIdx = 1; pIdx < activeList.length && preview.length < 2; pIdx++) {
        preview.push(activeList[pIdx].displayTitle);
      }
      var prevEl = document.createElement('span');
      prevEl.className = 'hero-footer-empty';
      prevEl.textContent = preview.length > 0 ? ('接下來：' + preview.join(' ｜ ')) : '這是最後一項待辦任務';
      dom.heroFooterContent.appendChild(prevEl);
      setText(dom.heroSource, isConnected() ? 'Google Tasks 同步' : '示例模式');
    }
  }

  function renderP1Slot(el, task, sideClass) {
    clearChildren(el);
    if (!task) {
      el.className = 'p1-box ' + sideClass + ' u-gray';
      var empty = document.createElement('div');
      empty.className = 'p1-box-empty';
      empty.textContent = '空檔 · 暫無次要焦點';
      el.appendChild(empty);
      return;
    }

    el.className = 'p1-box ' + sideClass + ' u-' + task.level;
    el.appendChild(makeCheckButton(task, false, false));

    var content = document.createElement('div');
    content.className = 'p1-content';

    var metaRow = document.createElement('div');
    metaRow.className = 'p1-meta-row';

    var badge = document.createElement('span');
    badge.className = 'badge badge-sm ' + task.badgeClass;
    badge.textContent = task.urgencyLabel;
    metaRow.appendChild(badge);

    var due = document.createElement('span');
    due.className = 'p1-due';
    due.textContent = task.dueShort + (task.listTitle ? (' · ' + task.listTitle) : '');
    metaRow.appendChild(due);

    var title = document.createElement('div');
    title.className = 'p1-title';
    title.textContent = task.displayTitle;

    content.appendChild(metaRow);
    content.appendChild(title);
    el.appendChild(content);
  }

  function renderP2Queue(queueTasks, totalExtra) {
    clearChildren(dom.p2Grid);
    if (queueTasks.length === 0) {
      setText(dom.p2CountBadge, '0 項');
      var empty = document.createElement('div');
      empty.className = 'p2-empty';
      empty.textContent = '暫無後續排隊任務';
      dom.p2Grid.appendChild(empty);
      return;
    }

    if (totalExtra > 0) {
      setText(dom.p2CountBadge, queueTasks.length + ' 項（+' + totalExtra + ' 項更多）');
    } else {
      setText(dom.p2CountBadge, queueTasks.length + ' 項');
    }

    var i, task, cell, textWrap, titleEl, dueEl, cls;
    for (i = 0; i < queueTasks.length; i++) {
      task = queueTasks[i];
      cls = 'p2-item u-' + task.level;
      if (i % 2 === 0) {
        cls += ' is-left';
      }
      if (i >= 2) {
        cls += ' is-row-last';
      }

      cell = document.createElement('div');
      cell.className = cls;
      cell.appendChild(makeCheckButton(task, true, false));

      textWrap = document.createElement('div');
      textWrap.className = 'p2-text';

      titleEl = document.createElement('span');
      titleEl.className = 'p2-title';
      titleEl.textContent = task.displayTitle;

      dueEl = document.createElement('span');
      dueEl.className = 'p2-due';
      dueEl.textContent = task.dueShort;

      textWrap.appendChild(titleEl);
      textWrap.appendChild(dueEl);
      cell.appendChild(textWrap);
      dom.p2Grid.appendChild(cell);
    }
  }

  function renderProgressAndCounts(model) {
    var done = model.completedToday.length;
    var total = model.totalToday;
    var pct = total > 0 ? Math.round((done / total) * 100) : 0;
    setText(dom.progressPct, pct + '%');
    setText(dom.progressRatio, '已完成 ' + done + ' / ' + total);
    setText(dom.countRed, '' + model.counts.red);
    setText(dom.countOrange, '' + model.counts.orange);
    setText(dom.countGreen, '' + model.counts.green);
    setText(dom.countGray, '' + model.counts.gray);
  }

  function renderRecentCard(model) {
    clearChildren(dom.recentList);
    if (state.recentView === 'done') {
      setText(dom.recentTitle, '今日已完成 (' + model.completedToday.length + ')');
      setText(dom.recentToggleBtn, '待辦池');
      if (model.completedToday.length === 0) {
        var e1 = document.createElement('div');
        e1.className = 'recent-empty';
        e1.textContent = '今日暫無已完成任務';
        dom.recentList.appendChild(e1);
        return;
      }
      var i, item, row, chk, titleEl;
      for (i = 0; i < model.completedToday.length && i < 4; i++) {
        item = model.completedToday[i];
        row = document.createElement('div');
        row.className = 'recent-row';
        row.setAttribute('title', '點擊恢復為未完成');

        chk = document.createElement('span');
        chk.className = 'recent-check';
        chk.textContent = '✓';

        titleEl = document.createElement('span');
        titleEl.className = 'recent-title is-done';
        titleEl.textContent = item.displayTitle;

        row.appendChild(chk);
        row.appendChild(titleEl);
        (function (t) {
          row.onclick = function () {
            toggleTaskStatus(t.id, t.listId, 'needsAction');
          };
        })(item);
        dom.recentList.appendChild(row);
      }
      return;
    }

    var pool = model.active.slice(7);
    if (pool.length === 0) {
      pool = model.active;
      setText(dom.recentTitle, '全部待辦 (' + model.active.length + ')');
    } else {
      setText(dom.recentTitle, '未顯示待辦 (' + pool.length + ')');
    }
    setText(dom.recentToggleBtn, '已完成');

    if (pool.length === 0) {
      var e2 = document.createElement('div');
      e2.className = 'recent-empty';
      e2.textContent = '暫無待辦任務';
      dom.recentList.appendChild(e2);
      return;
    }

    var j, bItem, bRow, dot, bTitle, bDue;
    for (j = 0; j < pool.length && j < 4; j++) {
      bItem = pool[j];
      bRow = document.createElement('div');
      bRow.className = 'recent-row';

      dot = document.createElement('span');
      dot.className = 'recent-dot ' + bItem.dotClass;

      bTitle = document.createElement('span');
      bTitle.className = 'recent-title';
      bTitle.textContent = bItem.displayTitle;

      bDue = document.createElement('span');
      bDue.className = 'recent-due';
      bDue.textContent = bItem.dueShort;

      bRow.appendChild(dot);
      bRow.appendChild(bTitle);
      bRow.appendChild(bDue);
      (function (t) {
        bRow.onclick = function () {
          toggleTaskStatus(t.id, t.listId, 'completed');
        };
      })(bItem);
      dom.recentList.appendChild(bRow);
    }
  }

  function renderBoard() {
    renderHeaderSubtitle();
    renderStatusBar();
    var model = buildBoardModel();
    var active = model.active;

    renderHero(active.length > 0 ? active[0] : null, active);

    var p1Count = 0;
    if (active.length > 1) { p1Count++; }
    if (active.length > 2) { p1Count++; }
    setText(dom.p1CountBadge, p1Count + ' 項');
    renderP1Slot(dom.p1Slot0, active.length > 1 ? active[1] : null, 'p1-box-left');
    renderP1Slot(dom.p1Slot1, active.length > 2 ? active[2] : null, 'p1-box-right');

    var p2Slice = active.slice(3, 7);
    var extra = active.length > 7 ? (active.length - 7) : 0;
    renderP2Queue(p2Slice, extra);

    renderProgressAndCounts(model);
    renderRecentCard(model);
    populateListSelects();
  }

  function populateListSelects() {
    var lists = state.lists || [];
    var i, selVal;

    if (dom.cfgListFilter) {
      selVal = state.conn.listId || 'ALL';
      clearChildren(dom.cfgListFilter);
      var allOpt = document.createElement('option');
      allOpt.value = 'ALL';
      allOpt.textContent = '全部清單（ALL）';
      dom.cfgListFilter.appendChild(allOpt);
      for (i = 0; i < lists.length; i++) {
        var opt = document.createElement('option');
        opt.value = lists[i].id;
        opt.textContent = lists[i].title;
        dom.cfgListFilter.appendChild(opt);
      }
      dom.cfgListFilter.value = selVal;
    }

    if (dom.addListSelect) {
      var prev = dom.addListSelect.value;
      clearChildren(dom.addListSelect);
      if (lists.length === 0) {
        var defOpt = document.createElement('option');
        defOpt.value = '@default';
        defOpt.textContent = '預設清單';
        dom.addListSelect.appendChild(defOpt);
      } else {
        for (i = 0; i < lists.length; i++) {
          var aOpt = document.createElement('option');
          aOpt.value = lists[i].id;
          aOpt.textContent = lists[i].title;
          dom.addListSelect.appendChild(aOpt);
        }
        if (prev) {
          dom.addListSelect.value = prev;
        }
        if (!dom.addListSelect.value && lists[0]) {
          dom.addListSelect.value = lists[0].id;
        }
      }
    }
  }

  /* -------------------- Google Apps Script JSONP Bridge -------------------- */
  function gasRequest(params, onSuccess, onError) {
    var baseUrl = trimStr(state.conn.gasUrl);
    if (!baseUrl) {
      if (onError) {
        onError('未設定 GAS Web App 網址');
      }
      return;
    }

    jsonpCounter++;
    var cbName = '__todoGasCb_' + jsonpCounter + '_' + new Date().getTime();
    var script = document.createElement('script');
    var finished = false;
    var timer = null;

    function cleanup() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (script && script.parentNode) {
        script.parentNode.removeChild(script);
      }
      try {
        delete window[cbName];
      } catch (e) {
        window[cbName] = undefined;
      }
    }

    window[cbName] = function (data) {
      if (finished) {
        return;
      }
      finished = true;
      cleanup();
      if (data && data.ok === false) {
        if (onError) {
          onError(data.error || 'Google Tasks 回傳錯誤');
        }
        return;
      }
      if (onSuccess) {
        onSuccess(data);
      }
    };

    var queryParts = ['callback=' + encodeURIComponent(cbName), '_t=' + new Date().getTime()];
    if (state.conn.token) {
      queryParts.push('token=' + encodeURIComponent(state.conn.token));
    }
    var k;
    for (k in params) {
      if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== undefined && params[k] !== null) {
        queryParts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])));
      }
    }

    var sep = baseUrl.indexOf('?') === -1 ? '?' : '&';
    script.src = baseUrl + sep + queryParts.join('&');
    script.async = true;
    script.onerror = function () {
      if (finished) {
        return;
      }
      finished = true;
      cleanup();
      if (onError) {
        onError('無法連線至 GAS 網址（請檢查部署權限是否設為「所有人」）');
      }
    };

    timer = setTimeout(function () {
      if (finished) {
        return;
      }
      finished = true;
      cleanup();
      if (onError) {
        onError('同步逾時，請稍後重試');
      }
    }, CFG.API_TIMEOUT_MS);

    document.body.appendChild(script);
  }

  function syncFromGas(isManual, onDone) {
    if (!isConnected()) {
      renderBoard();
      if (onDone) {
        onDone(false, '示例模式');
      }
      return;
    }
    if (state.isSyncing && !isManual) {
      return;
    }
    state.isSyncing = true;
    state.lastSyncText = isManual ? '正在手動同步 Google Tasks…' : '同步 Google Tasks 中…';
    renderStatusBar();

    gasRequest(
      { action: 'list', listId: 'ALL' },
      function (data) {
        state.isSyncing = false;
        state.isOffline = false;
        state.lists = data.lists || [];
        state.rawTasks = data.tasks || [];
        var now = getHktNow();
        var ts = pad2(now.hour) + ':' + pad2(now.minute) + ':' + pad2(now.second);
        state.lastSyncText = 'Google Tasks 已同步 ' + ts + ' · 每 60 秒自動更新';
        renderBoard();
        if (onDone) {
          onDone(true, '');
        }
      },
      function (errMsg) {
        state.isSyncing = false;
        state.isOffline = true;
        state.lastSyncText = '同步失敗：' + errMsg;
        renderStatusBar();
        if (dom.statusBar) {
          dom.statusBar.className = 'status-bar is-offline';
          setText(dom.lastUpdated, '同步失敗：' + errMsg + '（點擊重試）');
        }
        if (onDone) {
          onDone(false, errMsg);
        }
      }
    );
  }

  /* -------------------- Task Mutations (Optimistic UI) -------------------- */
  function toggleTaskStatus(taskId, listId, nextStatus) {
    var prevSnapshot = cloneArray(state.rawTasks);
    var i, found = null;
    for (i = 0; i < state.rawTasks.length; i++) {
      if (state.rawTasks[i].id === taskId) {
        found = state.rawTasks[i];
        break;
      }
    }
    if (!found) {
      return;
    }

    found.status = nextStatus;
    found.completed = nextStatus === 'completed' ? new Date().toISOString() : '';

    if (!isConnected()) {
      saveDemoData();
      renderBoard();
      return;
    }

    renderBoard();
    gasRequest(
      {
        action: nextStatus === 'completed' ? 'complete' : 'uncomplete',
        listId: listId || found.listId || '@default',
        taskId: taskId
      },
      function () {
        state.isOffline = false;
        syncFromGas(false);
      },
      function (errMsg) {
        state.rawTasks = prevSnapshot;
        state.isOffline = true;
        state.lastSyncText = '更新失敗：' + errMsg;
        renderBoard();
      }
    );
  }

  function addNewTask(title, urgencyLevel, dueKey, listId, notes, onDone) {
    var meta = URGENCY_META[urgencyLevel] || URGENCY_META.gray;
    var finalTitle = trimStr(title);
    if (!detectManualUrgency(finalTitle, notes)) {
      finalTitle = meta.tagPrefix + ' ' + finalTitle;
    }

    var listTitle = '';
    var i;
    for (i = 0; i < state.lists.length; i++) {
      if (state.lists[i].id === listId) {
        listTitle = state.lists[i].title;
        break;
      }
    }

    if (!isConnected()) {
      var demoTask = {
        id: 'local-' + new Date().getTime(),
        listId: listId || 'demo-personal',
        listTitle: listTitle || '個人',
        title: finalTitle,
        notes: trimStr(notes || ''),
        due: dueKey ? (dueKey + 'T00:00:00.000Z') : '',
        status: 'needsAction',
        position: '000' + new Date().getTime()
      };
      state.rawTasks.push(demoTask);
      saveDemoData();
      renderBoard();
      if (onDone) {
        onDone(true, '');
      }
      return;
    }

    gasRequest(
      {
        action: 'add',
        listId: listId || '@default',
        title: finalTitle,
        notes: trimStr(notes || ''),
        due: dueKey || ''
      },
      function () {
        state.isOffline = false;
        syncFromGas(true);
        if (onDone) {
          onDone(true, '');
        }
      },
      function (errMsg) {
        if (onDone) {
          onDone(false, errMsg);
        }
      }
    );
  }

  /* -------------------- Modals -------------------- */
  function openAddModal() {
    populateListSelects();
    dom.addTitleInput.value = '';
    dom.addNotesInput.value = '';
    dom.addDueInput.value = getHktNow().dateKey;
    addClass(dom.addError, 'is-hidden');
    setAddUrgency('red');
    removeClass(dom.modalAdd, 'is-hidden');
    setTimeout(function () {
      try {
        dom.addTitleInput.focus();
      } catch (e) {
        /* Ignore focus errors on legacy iOS */
      }
    }, 50);
  }

  function closeAddModal() {
    addClass(dom.modalAdd, 'is-hidden');
  }

  function setAddUrgency(level) {
    state.selectedAddUrgency = level;
    var btns = dom.addUrgencyGroup.getElementsByTagName('button');
    var i, btn, bLevel;
    for (i = 0; i < btns.length; i++) {
      btn = btns[i];
      bLevel = btn.getAttribute('data-level');
      if (bLevel === level) {
        addClass(btn, 'is-selected');
      } else {
        removeClass(btn, 'is-selected');
      }
    }
  }

  function openSettingsModal() {
    populateListSelects();
    dom.cfgGasUrl.value = state.conn.gasUrl || '';
    dom.cfgToken.value = state.conn.token || '';
    dom.cfgListFilter.value = state.conn.listId || 'ALL';
    addClass(dom.settingsError, 'is-hidden');
    updateSettingsStatusText();
    removeClass(dom.modalSettings, 'is-hidden');
  }

  function closeSettingsModal() {
    addClass(dom.modalSettings, 'is-hidden');
  }

  function updateSettingsStatusText() {
    if (isConnected()) {
      setText(dom.settingsConnStatus, '目前狀態：已設定 Google Tasks 連線（' + (state.isOffline ? '離線／錯誤' : '已啟用') + '）');
    } else {
      setText(dom.settingsConnStatus, '目前狀態：示例模式（未連接 Google Tasks）');
    }
  }

  /* -------------------- Events & Init -------------------- */
  function bindEvents() {
    dom.themeToggle.onclick = toggleTheme;
    dom.btnAdd.onclick = openAddModal;
    dom.btnSettings.onclick = openSettingsModal;

    dom.heroCompleteBtn.onclick = function () {
      if (state.currentHeroTask) {
        toggleTaskStatus(state.currentHeroTask.id, state.currentHeroTask.listId, 'completed');
      }
    };

    dom.recentToggleBtn.onclick = function () {
      state.recentView = state.recentView === 'done' ? 'backlog' : 'done';
      renderBoard();
    };

    dom.statusBar.onclick = function () {
      if (isConnected()) {
        syncFromGas(true);
      } else {
        openSettingsModal();
      }
    };

    dom.addCloseBtn.onclick = closeAddModal;
    dom.addCancelBtn.onclick = closeAddModal;
    dom.modalAdd.onclick = function (ev) {
      if (ev && ev.target === dom.modalAdd) {
        closeAddModal();
      }
    };

    var uBtns = dom.addUrgencyGroup.getElementsByTagName('button');
    var i;
    for (i = 0; i < uBtns.length; i++) {
      (function (btn) {
        btn.onclick = function () {
          setAddUrgency(btn.getAttribute('data-level') || 'gray');
        };
      })(uBtns[i]);
    }

    dom.addTaskForm.onsubmit = function (ev) {
      if (ev && ev.preventDefault) {
        ev.preventDefault();
      }
      var titleVal = trimStr(dom.addTitleInput.value);
      if (!titleVal) {
        setText(dom.addError, '請輸入任務標題');
        removeClass(dom.addError, 'is-hidden');
        return false;
      }
      addClass(dom.addError, 'is-hidden');
      dom.addSubmitBtn.disabled = true;
      setText(dom.addSubmitBtn, '儲存中…');

      addNewTask(
        titleVal,
        state.selectedAddUrgency,
        dom.addDueInput.value || '',
        dom.addListSelect.value || '@default',
        dom.addNotesInput.value || '',
        function (ok, errMsg) {
          dom.addSubmitBtn.disabled = false;
          setText(dom.addSubmitBtn, '儲存任務');
          if (ok) {
            closeAddModal();
          } else {
            setText(dom.addError, '新增失敗：' + errMsg);
            removeClass(dom.addError, 'is-hidden');
          }
        }
      );
      return false;
    };

    dom.settingsCloseBtn.onclick = closeSettingsModal;
    dom.modalSettings.onclick = function (ev) {
      if (ev && ev.target === dom.modalSettings) {
        closeSettingsModal();
      }
    };

    dom.settingsDemoBtn.onclick = function () {
      state.conn.gasUrl = '';
      state.conn.token = '';
      state.conn.listId = 'ALL';
      saveConnectionConfig();
      state.isOffline = false;
      state.lastSyncText = '';
      loadDemoData(true);
      dom.cfgGasUrl.value = '';
      dom.cfgToken.value = '';
      updateSettingsStatusText();
      renderBoard();
      closeSettingsModal();
    };

    dom.settingsTestBtn.onclick = function () {
      var urlVal = trimStr(dom.cfgGasUrl.value);
      var tokVal = trimStr(dom.cfgToken.value);
      if (!urlVal) {
        setText(dom.settingsError, '請先貼上 GAS Web App 網址');
        removeClass(dom.settingsError, 'is-hidden');
        return;
      }
      addClass(dom.settingsError, 'is-hidden');
      state.conn.gasUrl = urlVal;
      state.conn.token = tokVal;
      state.conn.listId = dom.cfgListFilter.value || 'ALL';
      saveConnectionConfig();

      setText(dom.settingsTestBtn, '測試中…');
      dom.settingsTestBtn.disabled = true;
      syncFromGas(true, function (ok, errMsg) {
        dom.settingsTestBtn.disabled = false;
        setText(dom.settingsTestBtn, '測試並同步');
        updateSettingsStatusText();
        if (ok) {
          setText(dom.settingsConnStatus, '連線成功！已同步 ' + state.rawTasks.length + ' 筆任務');
        } else {
          setText(dom.settingsError, '連線失敗：' + errMsg);
          removeClass(dom.settingsError, 'is-hidden');
        }
      });
    };

    dom.settingsForm.onsubmit = function (ev) {
      if (ev && ev.preventDefault) {
        ev.preventDefault();
      }
      state.conn.gasUrl = trimStr(dom.cfgGasUrl.value);
      state.conn.token = trimStr(dom.cfgToken.value);
      state.conn.listId = dom.cfgListFilter.value || 'ALL';
      saveConnectionConfig();

      if (isConnected()) {
        syncFromGas(true, function (ok, errMsg) {
          if (ok) {
            closeSettingsModal();
          } else {
            setText(dom.settingsError, '已儲存，但同步失敗：' + errMsg);
            removeClass(dom.settingsError, 'is-hidden');
          }
        });
      } else {
        loadDemoData(false);
        state.lastSyncText = '';
        state.isOffline = false;
        renderBoard();
        closeSettingsModal();
      }
      return false;
    };

    if (window.addEventListener) {
      window.addEventListener('offline', function () {
        state.isOffline = true;
        renderStatusBar();
      });
      window.addEventListener('online', function () {
        state.isOffline = false;
        if (isConnected()) {
          syncFromGas(true);
        } else {
          renderStatusBar();
        }
      });
      window.addEventListener('hashchange', function () {
        if (applyUrlConfigIfPresent()) {
          state.isOffline = false;
          closeSettingsModal();
          updateSettingsStatusText();
          renderBoard();
          if (isConnected()) {
            syncFromGas(true);
          }
        }
      });
    }
  }

  function cacheDom() {
    dom.board = byId('board');
    dom.siteSubtitle = byId('site-subtitle');
    dom.btnAdd = byId('btn-add');
    dom.btnSettings = byId('btn-settings');
    dom.themeToggle = byId('theme-toggle');
    dom.themeLabelFull = byId('theme-label-full');
    dom.themeLabelShort = byId('theme-label-short');

    dom.cardHero = byId('card-hero');
    dom.heroUrgencyBadge = byId('hero-urgency-badge');
    dom.heroListBadge = byId('hero-list-badge');
    dom.heroCompleteBtn = byId('hero-complete-btn');
    dom.heroTitle = byId('hero-title');
    dom.heroDue = byId('hero-due');
    dom.heroNotes = byId('hero-notes');
    dom.heroFooterContent = byId('hero-footer-content');
    dom.heroSource = byId('hero-source');

    dom.p1CountBadge = byId('p1-count-badge');
    dom.p1Slot0 = byId('p1-slot-0');
    dom.p1Slot1 = byId('p1-slot-1');

    dom.p2CountBadge = byId('p2-count-badge');
    dom.p2Grid = byId('p2-grid');

    dom.clockDate = byId('clock-date');
    dom.clockTime = byId('clock-time');
    dom.clockService = byId('clock-service');

    dom.progressPct = byId('progress-pct');
    dom.progressRatio = byId('progress-ratio');
    dom.countRed = byId('count-red');
    dom.countOrange = byId('count-orange');
    dom.countGreen = byId('count-green');
    dom.countGray = byId('count-gray');

    dom.recentTitle = byId('recent-title');
    dom.recentToggleBtn = byId('recent-toggle-btn');
    dom.recentList = byId('recent-list');

    dom.statusBar = byId('status-bar');
    dom.lastUpdated = byId('last-updated');

    dom.modalAdd = byId('modal-add');
    dom.addCloseBtn = byId('add-close-btn');
    dom.addCancelBtn = byId('add-cancel-btn');
    dom.addTaskForm = byId('add-task-form');
    dom.addTitleInput = byId('add-title-input');
    dom.addUrgencyGroup = byId('add-urgency-group');
    dom.addDueInput = byId('add-due-input');
    dom.addListSelect = byId('add-list-select');
    dom.addNotesInput = byId('add-notes-input');
    dom.addError = byId('add-error');
    dom.addSubmitBtn = byId('add-submit-btn');

    dom.modalSettings = byId('modal-settings');
    dom.settingsCloseBtn = byId('settings-close-btn');
    dom.settingsForm = byId('settings-form');
    dom.settingsConnStatus = byId('settings-conn-status');
    dom.cfgGasUrl = byId('cfg-gas-url');
    dom.cfgToken = byId('cfg-token');
    dom.cfgListFilter = byId('cfg-list-filter');
    dom.settingsError = byId('settings-error');
    dom.settingsDemoBtn = byId('settings-demo-btn');
    dom.settingsTestBtn = byId('settings-test-btn');
  }

  function init() {
    cacheDom();
    initTheme();
    loadConnectionConfig();
    bindEvents();

    updateClock();
    if (isConnected()) {
      renderBoard();
      syncFromGas(true);
    } else {
      loadDemoData(false);
      renderBoard();
    }

    state.timers.clock = setInterval(updateClock, 1000);
    state.timers.sync = setInterval(function () {
      if (isConnected() && !state.isOffline) {
        syncFromGas(false);
      } else {
        /* Refresh relative countdown text for "today due" tasks */
        renderBoard();
      }
    }, CFG.REFRESH_TASKS_MS);
    state.timers.pixelShift = setInterval(applyPixelShift, CFG.PIXEL_SHIFT_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
