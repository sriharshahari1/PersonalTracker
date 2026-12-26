(() => {
  'use strict';

  /* ---------- Storage (IndexedDB, one record) ---------- */
  const DB_NAME = 'planner';
  const STORE = 'kv';
  const KEY = 'state';

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbGet() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbSet(value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ---------- State ---------- */
  const DEFAULT_STATE = { name: '', goals: [], tickets: [], settings: { theme: null } };
  let state = structuredClone(DEFAULT_STATE);
  let view = 'home';
  let pendingEdit = null;

  async function save() {
    try {
      await dbSet(state);
    } catch (err) {
      toast('Could not save. Try exporting a backup.');
    }
  }

  async function load() {
    try {
      const saved = await dbGet();
      if (saved) state = { ...structuredClone(DEFAULT_STATE), ...saved };
    } catch (err) {
      toast('Storage is unavailable in this browser.');
    }
  }

  /* ---------- Helpers ---------- */
  const $ = (sel) => document.querySelector(sel);
  const app = $('#app');
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const fmt = (n) => Number((+n || 0).toFixed(2)).toLocaleString('en-IN');
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  // Back arrow shown before the page title. It returns to the home page.
  const backBtn = () => `<button class="icon-plain back" data-nav="home" aria-label="Back to home">${Icons.svg('arrow-left')}</button>`;

  const WIN_LABEL = { day: 'today', week: 'this week', month: 'this month' };
  const WIN_NAME = { day: 'Daily', week: 'Weekly', month: 'Monthly' };

  /* Period keys: one bucket per day, ISO week or calendar month. */
  function localKey(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function isoWeekKey(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
    return `${t.getUTCFullYear()}-W${pad(week)}`;
  }

  function periodKey(win, d = new Date()) {
    if (win === 'day') return localKey(d);
    if (win === 'week') return isoWeekKey(d);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  }

  /* How many periods fit in the current year, so a yearly target can be split. */
  function periodsPerYear(win, d = new Date()) {
    if (win === 'day') {
      const y = d.getFullYear();
      return Math.round((new Date(y, 11, 31) - new Date(y, 0, 1)) / 86400000) + 1;
    }
    return win === 'week' ? 52 : 12;
  }

  function goalStats(g) {
    const per = g.target / periodsPerYear(g.window);
    const key = periodKey(g.window);
    const cur = (g.progress && g.progress[key]) || 0;
    const total = Object.values(g.progress || {}).reduce((sum, v) => sum + (+v || 0), 0);
    const pct = per > 0 ? Math.min(100, (cur / per) * 100) : 0;
    return { per, cur, total, pct, done: cur >= per - 1e-9 };
  }

  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  function todayStr() {
    return new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  /* ---------- Theme ---------- */
  function applyTheme() {
    const theme = state.settings.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0E1A2B' : '#14213D';
  }

  /* ---------- Toast, sheet, drawer ---------- */
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function openSheet(html) {
    $('#sheetBody').innerHTML = html;
    const sheet = $('#sheet');
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    const first = $('#sheetBody input');
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 300);
  }

  function closeSheet() {
    const sheet = $('#sheet');
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    document.activeElement?.blur();
  }

  function setDrawer(open) {
    $('#drawer').classList.toggle('open', open);
    $('#overlay').classList.toggle('show', open);
    $('#menuBtn').setAttribute('aria-expanded', String(open));
    $('#menuBtn').innerHTML = Icons.svg(open ? 'xmark' : 'menu');
    $('#drawer').setAttribute('aria-hidden', String(!open));
    if (open) renderDrawer();
  }

  const NAV = [
    ['home', 'Home'], ['goals', 'Goals'], ['money', 'Money'], ['tickets', 'Tickets'], ['calendar', 'Calendar']
  ];

  const NAV_ICON = { home: 'home', goals: 'trophy', money: 'wallet', tickets: 'ticket', calendar: 'calendar' };

  function renderDrawer() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const initial = esc((state.name || '?').trim().charAt(0).toUpperCase());
    $('#drawer').innerHTML = `
      <div class="drawer-head">
        <div class="avatar">${initial}</div>
        <div>
          <div class="dname">${esc(state.name || 'Set your name')}</div>
          <button class="link" data-act="rename">Change name</button>
        </div>
      </div>
      <nav class="menu">
        ${NAV.map(([v, label]) => `<button class="nav-item ${view === v ? 'active' : ''}" data-nav="${v}">${Icons.svg(NAV_ICON[v])}<span>${label}</span></button>`).join('')}
      </nav>
      <div class="menu-foot">
        <button class="row" data-act="theme"><span>Dark mode</span><span class="switch ${dark ? 'on' : ''}"></span></button>
        <button class="row" data-act="export"><span>Export backup</span></button>
        <button class="row" data-act="import"><span>Import backup</span></button>
      </div>`;
  }

  /* ---------- Views ---------- */
  const icon = (v) => Icons.svg(NAV_ICON[v]);

  function sectionCard(v, title, sub, live) {
    return `
      <button class="card" data-nav="${v}">
        <span class="card-ico">${icon(v)}</span>
        <span class="card-txt"><b>${title}</b><small>${sub}</small></span>
        ${live ? '' : '<span class="soon">Soon</span>'}
      </button>`;
  }

  function tileHTML(g) {
    const s = goalStats(g);
    return `
      <button class="tile ${s.done ? 'done' : ''}" data-act="log" data-id="${g.id}">
        <span class="ring" style="--p:${s.pct.toFixed(1)}"><span>${s.done ? '✓' : Math.round(s.pct) + '%'}</span></span>
        <span class="tile-body">
          <h3>${esc(g.name)}</h3>
          <p class="period">${fmt(s.cur)} / ${fmt(s.per)} ${esc(g.unit)} ${WIN_LABEL[g.window]}</p>
          <p class="total">${fmt(s.total)} / ${fmt(g.target)} ${esc(g.unit)} in total</p>
        </span>
      </button>`;
  }

  function onboardingHTML() {
    return `
      <section class="onboard page-enter">
        <h1>Hi there</h1>
        <p>What should I call you?</p>
        <form data-form="name" class="stack">
          <label>Your name
            <input name="name" maxlength="30" placeholder="Your name" required autocomplete="given-name">
          </label>
          <button class="btn primary block">Continue</button>
        </form>
      </section>`;
  }

  function homeHTML() {
    const hasData = state.goals.length > 0;
    const tiles = state.goals.length
      ? state.goals.map(tileHTML).join('')
      : '<div class="empty">No goals yet. Add one from Goals.</div>';

    return `
      <section class="hero page-enter">
        <p class="hi">${greeting()}</p>
        <h1>${hasData ? 'Welcome back' : 'Welcome'}, ${esc(state.name)}</h1>
        <p class="date">${todayStr()}</p>
      </section>
      <h2 class="section-title">Today's tasks</h2>
      <div class="tiles">${tiles}</div>
      <h2 class="section-title">Your planner</h2>
      <div class="grid">
        ${sectionCard('goals', 'Goals', 'Yearly targets, split up', true)}
        ${sectionCard('money', 'Money', 'Spending and autopay', false)}
        ${sectionCard('tickets', 'Tickets', 'Passes and boarding', true)}
        ${sectionCard('calendar', 'Calendar', 'Everything by date', false)}
      </div>`;
  }

  function goalsHTML() {
    const list = state.goals.length
      ? state.goals.map((g) => `
          <div class="row-card">
            <div>
              <h3>${esc(g.name)}</h3>
              <p class="muted">${fmt(g.target)} ${esc(g.unit)} a year · ${fmt(goalStats(g).per)} ${esc(g.unit)} ${WIN_NAME[g.window].toLowerCase()}</p>
            </div>
            <div class="row-actions">
              <button class="icon-plain" data-act="edit" data-id="${g.id}" aria-label="Edit ${esc(g.name)}">${Icons.svg('edit-pencil')}</button>
              <button class="icon-plain danger" data-act="delete" data-id="${g.id}" aria-label="Delete ${esc(g.name)}">${Icons.svg('trash')}</button>
            </div>
          </div>`).join('')
      : '<div class="empty">Add a goal, like "12 books a year", and split it into days, weeks or months.</div>';

    return `
      <section class="page-enter">
        <div class="page-head">
          <div class="page-title">${backBtn()}<h1>Goals</h1></div>
          <button class="icon-plain add" data-act="new" aria-label="New goal">${Icons.svg('plus')}</button>
        </div>
        <div class="stack">${list}</div>
      </section>`;
  }

  function comingSoonHTML(v) {
    const label = NAV.find(([key]) => key === v)?.[1] || 'This section';
    return `
      <section class="page-enter">
        <div class="page-head"><div class="page-title">${backBtn()}<h1>${label}</h1></div></div>
        <div class="empty">${label} arrives in the next version.</div>
      </section>`;
  }

  /* ---------- Sheets ---------- */
  function goalFormHTML(g) {
    const v = g || { name: '', target: '', unit: '', window: 'month' };
    return `
      <h2>${g ? 'Edit goal' : 'New goal'}</h2>
      <form data-form="goal" data-id="${g ? g.id : ''}" class="stack">
        <label>Activity
          <input name="name" required maxlength="40" placeholder="e.g. Book reading" value="${esc(v.name)}">
        </label>
        <div class="two">
          <label>Yearly target
            <input name="target" type="number" min="0.01" step="any" required value="${v.target}">
          </label>
          <label>Unit
            <input name="unit" required maxlength="20" placeholder="books" value="${esc(v.unit)}">
          </label>
        </div>
        <label>Split it by
          <select name="window">
            ${['day', 'week', 'month'].map((w) => `<option value="${w}" ${v.window === w ? 'selected' : ''}>${WIN_NAME[w]}</option>`).join('')}
          </select>
        </label>
        <button class="btn primary block">Save goal</button>
      </form>`;
  }

  function logFormHTML(g) {
    const s = goalStats(g);
    const cur = (g.progress && g.progress[periodKey(g.window)]) || '';
    return `
      <h2>${esc(g.name)}</h2>
      <p class="muted">Goal ${WIN_LABEL[g.window]}: ${fmt(s.per)} ${esc(g.unit)}</p>
      <form data-form="log" data-id="${g.id}" class="stack" style="margin-top:14px">
        <label>How many ${esc(g.unit)} ${WIN_LABEL[g.window]}?
          <input name="amount" type="number" min="0" step="any" value="${cur}" placeholder="0">
        </label>
        <button class="btn primary block">Save progress</button>
      </form>`;
  }

  function nameFormHTML() {
    return `
      <h2>Your name</h2>
      <form data-form="name" class="stack" style="margin-top:14px">
        <label>Name
          <input name="name" maxlength="30" required value="${esc(state.name)}">
        </label>
        <button class="btn primary block">Save name</button>
      </form>`;
  }

  function editChoiceHTML(name) {
    return `
      <h2>Update ${esc(name)}</h2>
      <p class="muted">Do you want to keep the progress you've already logged, or start this goal again?</p>
      <div class="stack" style="margin-top:16px">
        <button class="btn primary block" data-act="keep-progress">Continue where we left off</button>
        <button class="btn block danger" data-act="reset-progress">Erase old data</button>
      </div>`;
  }

  async function applyPendingEdit(reset) {
    if (!pendingEdit) return;
    const goal = state.goals.find((g) => g.id === pendingEdit.id);
    if (goal) {
      Object.assign(goal, pendingEdit.values);
      if (reset) goal.progress = {};
    }
    pendingEdit = null;
    closeSheet();
    await save();
    render();
    toast(reset ? 'Goal updated and old data erased' : 'Goal updated, progress kept');
  }

  /* ---------- Render ---------- */
  function render() {
    applyTheme();
    if (!state.name) {
      app.innerHTML = onboardingHTML();
      return;
    }
    const views = {
      home: homeHTML,
      goals: goalsHTML,
      tickets: () => window.PlannerTickets.pageHTML()
    };
    app.innerHTML = views[view] ? views[view]() : comingSoonHTML(view);
  }

  function go(v) {
    view = v;
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* ---------- Export / import ---------- */
  function exportData() {
    const payload = { app: 'planner', version: 1, exportedAt: new Date().toISOString(), ...state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const a = document.createElement('a');
    a.href = url;
    a.download = `planner-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Backup saved to Downloads or Files');
  }

  /* ---------- Events ---------- */
  document.addEventListener('click', async (e) => {
    if (e.target.id === 'overlay') return setDrawer(false);
    if (e.target.id === 'sheet') return closeSheet();
    if (e.target.closest('#menuBtn')) return setDrawer(!$('#drawer').classList.contains('open'));

    const nav = e.target.closest('[data-nav]');
    if (nav) {
      setDrawer(false);
      return go(nav.dataset.nav);
    }

    if (window.PlannerTickets.handleClick(e)) return;

    const el = e.target.closest('[data-act]');
    if (!el) return;

    const act = el.dataset.act;
    const goal = state.goals.find((g) => g.id === el.dataset.id);

    switch (act) {
      case 'log':
        if (goal) openSheet(logFormHTML(goal));
        break;
      case 'new':
        openSheet(goalFormHTML());
        break;
      case 'edit':
        if (goal) openSheet(goalFormHTML(goal));
        break;
      case 'delete':
        if (goal && confirm(`Delete "${goal.name}"? This removes its progress too.`)) {
          state.goals = state.goals.filter((g) => g.id !== goal.id);
          await save();
          render();
          toast('Goal deleted');
        }
        break;
      case 'keep-progress':
        await applyPendingEdit(false);
        break;
      case 'reset-progress':
        await applyPendingEdit(true);
        break;
      case 'rename':
        setDrawer(false);
        openSheet(nameFormHTML());
        break;
      case 'theme':
        state.settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        applyTheme();
        renderDrawer();
        await save();
        break;
      case 'export':
        exportData();
        break;
      case 'import':
        $('#importFile').click();
        break;
    }
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target;
    if (await window.PlannerTickets.handleSubmit(form, e)) return;
    const type = form.dataset.form;
    if (!type) return;
    e.preventDefault();

    const data = new FormData(form);

    if (type === 'name') {
      state.name = String(data.get('name')).trim();
      toast(`Hello, ${state.name}`);
    }

    if (type === 'goal') {
      const target = +data.get('target');
      if (!(target > 0)) return toast('Enter a target above 0');
      const values = {
        name: String(data.get('name')).trim(),
        target,
        unit: String(data.get('unit')).trim(),
        window: data.get('window')
      };
      const existing = state.goals.find((g) => g.id === form.dataset.id);
      if (existing) {
        pendingEdit = { id: existing.id, values };
        return openSheet(editChoiceHTML(existing.name));
      }
      state.goals.push({ id: uid(), ...values, progress: {}, createdAt: Date.now() });
      toast('Goal saved');
    }

    if (type === 'log') {
      const goal = state.goals.find((g) => g.id === form.dataset.id);
      if (!goal) return;
      const amount = Math.max(0, +data.get('amount') || 0);
      goal.progress = goal.progress || {};
      goal.progress[periodKey(goal.window)] = amount;
      toast(goalStats(goal).done ? `${goal.name} complete for ${WIN_LABEL[goal.window]}` : 'Progress updated');
    }

    closeSheet();
    await save();
    render();
  });

  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.goals)) throw new Error('This file is not a planner backup.');
      state = { ...structuredClone(DEFAULT_STATE), ...data };
      await save();
      view = 'home';
      render();
      toast('Backup imported');
    } catch (err) {
      toast(err.message || 'Import failed');
    }
  });

  /* ---------- Boot ---------- */
  async function init() {
    $('#menuBtn').innerHTML = Icons.svg('menu');
    await load();
    window.PlannerTickets.init({
      getState: () => state,
      save,
      render,
      openSheet,
      closeSheet,
      toast,
      uid
    });
    applyTheme();
    render();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  init();
})();
