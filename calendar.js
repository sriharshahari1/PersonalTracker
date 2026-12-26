/* Calendar module. Shown on the home page with a weekly or monthly view.
   Each ticket appears on its date. Tapping an item opens its full ticket card. */
(() => {
  'use strict';

  let ctx = null;
  let mode = 'week';            // 'week' | 'month'
  let selected = '';            // selected date, YYYY-MM-DD
  let monthCursor = '';         // first day of the month shown in monthly view

  /* ---------- Date helpers ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayISO = () => iso(new Date());
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
  const monthStart = (s) => `${s.slice(0, 7)}-01`;

  function addMonths(s, n) {
    const d = parseISO(monthStart(s));
    d.setMonth(d.getMonth() + n);
    return iso(d);
  }

  // Weeks start on Monday, as in India.
  function weekStart(s) {
    const d = parseISO(s);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return iso(d);
  }

  const fmtDate = (s) => (s ? s.split('-').reverse().join('/') : '');
  const fmtTime = (hm) => {
    if (!hm) return '';
    const [h, m] = hm.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  };

  // Time pill: a start and end time shows both, e.g. "6:30 am – 9:45 am".
  function pill(start, end) {
    if (start && end) return `${fmtTime(start)} – ${fmtTime(end)}`;
    return fmtTime(start) || 'All day';
  }

  /* ---------- Events from tickets ---------- */
  function eventsByDate() {
    const P = window.PlannerTickets;
    const map = {};

    for (const t of ctx.getState().tickets || []) {
      const info = P.info(t);
      const base = { tid: t.id, color: info.color, label: info.label, icon: P.iconName(t) };
      let e;

      if (t.category === 'transport') {
        e = { ...base, date: t.startDate, start: t.startTime, end: t.endTime, title: t.name, sub: `${t.startPlace} to ${t.endPlace}` };
      } else if (t.category === 'movie') {
        const sub = [t.screen && `Screen ${t.screen}`, t.seats && `Seats ${t.seats}`].filter(Boolean).join(' · ');
        e = { ...base, date: t.date, start: t.time, end: '', title: t.name, sub };
      } else if (t.category === 'hotel') {
        e = { ...base, date: t.checkInDate, start: t.checkInTime, end: t.checkOutTime, title: t.name,
              sub: t.checkOutDate ? `Check out ${fmtDate(t.checkOutDate)}` : '' };
      } else {
        e = { ...base, date: t.date, start: t.time, end: '', title: t.name, sub: '' };
      }

      if (!e.date) continue;
      (map[e.date] ||= []).push(e);
    }

    for (const day of Object.keys(map)) {
      map[day].sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    }
    return map;
  }

  /* ---------- Shared pieces ---------- */
  const icon = (name, cls = '') => window.Icons.svg(name, cls);

  // Full tile, used in the weekly view. Long text is cut to one line.
  function tileHTML(e) {
    return `
      <button class="cal-tile" style="--tc:${e.color}" data-cal-act="item" data-tid="${esc(e.tid)}">
        <span class="ct-top">
          <span class="ct-pill">${esc(pill(e.start, e.end))}</span>
          <span class="ct-ico">${icon(e.icon)}</span>
        </span>
        <span class="ct-title">${esc(e.title)}</span>
        <span class="ct-tag">${esc(e.label)}</span>
      </button>`;
  }

  // Compact row, used under the monthly grid. Names only, cut to one line.
  function rowHTML(e) {
    return `
      <button class="cal-row" style="--tc:${e.color}" data-cal-act="item" data-tid="${esc(e.tid)}">
        <span class="cr-dot"></span>
        <span class="cr-title">${esc(e.title)}</span>
        <span class="cr-time">${esc(e.start ? fmtTime(e.start) : 'All day')}</span>
      </button>`;
  }

  /* ---------- Weekly view ---------- */
  function weekHTML(map) {
    const first = weekStart(selected);
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(first, i));
    const today = todayISO();

    const strip = days.map((d) => {
      const p = parseISO(d);
      const name = p.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase();
      const busy = (map[d] || []).length > 0;
      return `
        <button class="wk-day ${d === selected ? 'sel' : ''} ${d === today ? 'today' : ''}" data-cal-act="day" data-date="${d}">
          <span class="wk-name">${name}</span>
          <span class="wk-num">${p.getDate()}</span>
          <span class="wk-dot ${busy ? 'on' : ''}"></span>
        </button>`;
    }).join('');

    const items = (map[selected] || []).map(tileHTML).join('')
      || '<div class="cal-empty">Nothing planned for this day.</div>';

    return `
      <div class="cal-nav">
        <button class="icon-plain" data-cal-act="prev" aria-label="Previous week">${icon('nav-arrow-left')}</button>
        <span class="cal-range">${fmtDate(days[0])} – ${fmtDate(days[6])}</span>
        <button class="icon-plain" data-cal-act="next" aria-label="Next week">${icon('nav-arrow-right')}</button>
      </div>
      <div class="wk-strip">${strip}</div>
      <div class="cal-list">${items}</div>`;
  }

  /* ---------- Monthly view ---------- */
  function monthHTML(map) {
    const cursor = monthCursor;
    const first = parseISO(cursor);
    const title = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const offset = (first.getDay() + 6) % 7;
    const rows = Math.ceil((offset + daysInMonth) / 7);
    const gridStart = addDays(cursor, -offset);
    const today = todayISO();

    const cells = [];
    for (let i = 0; i < rows * 7; i++) {
      const d = addDays(gridStart, i);
      const inMonth = d.slice(0, 7) === cursor.slice(0, 7);
      const chips = (map[d] || []).slice(0, 3).map((e) =>
        `<span class="mo-chip" style="--tc:${e.color}" data-cal-act="item" data-tid="${esc(e.tid)}">${esc(e.title)}</span>`
      ).join('');
      cells.push(`
        <button class="mo-cell ${inMonth ? '' : 'out'} ${d === selected ? 'sel' : ''} ${d === today ? 'today' : ''}" data-cal-act="day" data-date="${d}">
          <span class="mo-num">${parseISO(d).getDate()}</span>
          <span class="mo-chips">${chips}</span>
        </button>`);
    }

    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span>${d}</span>`).join('');
    const items = (map[selected] || []).map(rowHTML).join('')
      || '<div class="cal-empty">Nothing planned for this day.</div>';

    return `
      <div class="cal-nav">
        <button class="icon-plain" data-cal-act="prev" aria-label="Previous month">${icon('nav-arrow-left')}</button>
        <span class="cal-range">${esc(title)}</span>
        <button class="icon-plain" data-cal-act="next" aria-label="Next month">${icon('nav-arrow-right')}</button>
      </div>
      <div class="mo-weekdays">${weekdays}</div>
      <div class="mo-grid">${cells.join('')}</div>
      <div class="cal-list">
        <p class="cal-day-label">${fmtDate(selected)}</p>
        ${items}
      </div>`;
  }

  /* ---------- Public API ---------- */
  function homeHTML() {
    const map = eventsByDate();
    const toggle = `
      <div class="seg" role="tablist">
        <button class="${mode === 'week' ? 'on' : ''}" data-cal-act="view" data-view="week">Weekly</button>
        <button class="${mode === 'month' ? 'on' : ''}" data-cal-act="view" data-view="month">Monthly</button>
      </div>`;
    const body = mode === 'week' ? weekHTML(map) : monthHTML(map);
    return `<section class="cal">${toggle}${body}</section>`;
  }

  function handleClick(e) {
    const el = e.target.closest('[data-cal-act]');
    if (!el) return false;

    switch (el.dataset.calAct) {
      case 'view':
        mode = el.dataset.view;
        monthCursor = monthStart(selected);
        break;
      case 'day':
        selected = el.dataset.date;
        monthCursor = monthStart(selected);
        break;
      case 'prev':
        if (mode === 'week') selected = addDays(selected, -7);
        else monthCursor = addMonths(monthCursor, -1);
        if (mode === 'month') selected = monthCursor;
        break;
      case 'next':
        if (mode === 'week') selected = addDays(selected, 7);
        else monthCursor = addMonths(monthCursor, 1);
        if (mode === 'month') selected = monthCursor;
        break;
      case 'item':
        window.PlannerTickets.openDetail(el.dataset.tid);
        return true;
      default:
        return false;
    }

    ctx.render();
    return true;
  }

  function init(context) {
    ctx = context;
    selected = todayISO();
    monthCursor = monthStart(selected);
  }

  window.PlannerCalendar = { init, homeHTML, handleClick };
})();
