/* Tickets module. The main app passes in its state and helpers through init(). */
(() => {
  'use strict';

  let ctx = null;
  let fileInput = null;

  /* ---------- Categories ---------- */
  const CATEGORIES = {
    flight:  { label: 'Flight',       color: '#3A6FF7', travel: true },
    train:   { label: 'Train',        color: '#1B998B', travel: true },
    bus:     { label: 'Bus',          color: '#E08E00', travel: true },
    movie:   { label: 'Movie',        color: '#9B5DE5', travel: false },
    hotel:   { label: 'Hotel',        color: '#E0479E', travel: false },
    concert: { label: 'Concert pass', color: '#EF476F', travel: false },
    custom:  { label: 'Custom',       color: '#5B6478', travel: false }
  };
  const CATEGORY_ORDER = ['flight', 'train', 'bus', 'movie', 'hotel', 'concert', 'custom'];

  const ICONS = {
    flight: '<path d="M21 3L3 10.5l7 2.5 2.5 7L21 3z"/>',
    train: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 17l-2 4M15 17l2 4"/><circle cx="9" cy="14" r=".9"/><circle cx="15" cy="14" r=".9"/>',
    bus: '<rect x="4" y="3" width="16" height="14" rx="3"/><path d="M4 11h16M8 17v3M16 17v3"/><circle cx="8.5" cy="14" r=".9"/><circle cx="15.5" cy="14" r=".9"/>',
    movie: '<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M3 9l2-5h16l-2 5M8 4l3 5M13 4l3 5"/>',
    hotel: '<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11" r="1.5"/>',
    concert: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>',
    custom: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>'
  };

  // Locomotive illustration for trains. Colours come from the card's --tc variable.
  const LOCO = `
    <svg class="loco" viewBox="0 0 120 70" aria-hidden="true">
      <rect class="body" x="14" y="26" width="70" height="30" rx="6"/>
      <rect class="body" x="62" y="10" width="18" height="18" rx="3"/>
      <rect class="body" x="84" y="30" width="26" height="26" rx="5"/>
      <rect class="win" x="24" y="34" width="22" height="12" rx="2"/>
      <rect class="win" x="90" y="36" width="14" height="10" rx="2"/>
      <circle class="wheel" cx="28" cy="60" r="7"/>
      <circle class="wheel" cx="68" cy="60" r="7"/>
      <circle class="wheel" cx="98" cy="60" r="7"/>
      <path class="rail" d="M4 68h112"/>
    </svg>`;

  /* ---------- Small helpers ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function catInfo(t) {
    const base = CATEGORIES[t.category] || CATEGORIES.custom;
    return { ...base, label: t.category === 'custom' ? (t.customLabel || 'Custom') : base.label };
  }

  function icon(cat) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[cat] || ICONS.custom}</svg>`;
  }

  function vehicle(cat) {
    if (cat === 'train') return LOCO;
    return `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[cat] || ICONS.custom}</svg>`;
  }

  // 2026-12-27 -> 27/12/2026
  function fmtDate(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  // 19:30 -> 7:30 pm
  function fmtTime(hm) {
    if (!hm) return '';
    const [h, m] = hm.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  }

  function dayName(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'long' });
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function sorted(list) {
    return [...list].sort((a, b) =>
      `${a.date} ${a.startTime || ''}`.localeCompare(`${b.date} ${b.startTime || ''}`));
  }

  // Empty string when blank, null when it is not a valid web address.
  function normalizeUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    try {
      const u = new URL(withScheme);
      return ['http:', 'https:'].includes(u.protocol) ? u.href : null;
    } catch {
      return null;
    }
  }

  function qrSVG(text) {
    try {
      const q = window.qrcode(0, 'M');
      q.addData(text);
      q.make();
      return q.createSvgTag(4, 2);
    } catch {
      return '<p class="muted">This QR code could not be drawn.</p>';
    }
  }

  /* ---------- Wallet-style card ---------- */
  function cardHTML(t, opts = {}) {
    const info = catInfo(t);
    const interactive = opts.interactive ? ` data-tk-act="open" data-id="${t.id}"` : '';

    const head = `
      <header class="tk-head">
        <span class="tk-cat">${icon(t.category)}<span>${esc(info.label)}</span></span>
        <span class="tk-date">${fmtDate(t.date)}</span>
      </header>`;

    let body;
    if (info.travel) {
      body = `
        <p class="tk-name">${esc(t.name)}</p>
        <div class="route">
          <div class="place"><b>${esc(t.from)}</b><small>${fmtTime(t.startTime)}</small></div>
          <div class="vehicle">${vehicle(t.category)}</div>
          <div class="place end"><b>${esc(t.to)}</b><small>${fmtTime(t.endTime)}</small></div>
        </div>
        ${t.subtext ? `<p class="tk-sub">${esc(t.subtext)}</p>` : ''}`;
    } else {
      body = `
        <h3 class="tk-title">${esc(t.name)}</h3>
        ${t.subtext ? `<p class="tk-sub">${esc(t.subtext)}</p>` : ''}
        <p class="tk-time">${dayName(t.date)}, ${fmtTime(t.startTime)}</p>`;
    }

    const links = [
      t.link ? `<a class="tk-btn" href="${esc(t.link)}" target="_blank" rel="noopener">Open ticket</a>` : '',
      t.mapLink ? `<a class="tk-btn" href="${esc(t.mapLink)}" target="_blank" rel="noopener">Show location</a>` : ''
    ].join('');

    return `
      <article class="tk-card" style="--tc:${info.color}"${interactive}>
        ${head}
        <div class="tk-body">${body}</div>
        ${t.qr ? `<div class="tk-perf"></div><div class="tk-qr"><div class="qr-box">${qrSVG(t.qr)}</div></div>` : ''}
        ${links ? `<div class="tk-perf"></div><div class="tk-actions">${links}</div>` : ''}
      </article>`;
  }

  function detailHTML(t) {
    return `
      ${cardHTML(t)}
      <div class="stack" style="margin-top:14px">
        <button class="btn block" data-tk-act="edit" data-id="${t.id}">Edit ticket</button>
        <button class="btn block danger" data-tk-act="delete" data-id="${t.id}">Delete ticket</button>
      </div>`;
  }

  /* ---------- Form ---------- */
  function formHTML(t) {
    const v = {
      category: 'flight', customLabel: '', name: '', date: todayISO(),
      startTime: '', endTime: '', from: '', to: '', subtext: '', link: '', mapLink: '', qr: '',
      ...(t || {})
    };
    const options = CATEGORY_ORDER.map((k) =>
      `<option value="${k}" ${v.category === k ? 'selected' : ''}>${CATEGORIES[k].label}</option>`).join('');

    return `
      <h2>${t ? 'Edit ticket' : 'New ticket'}</h2>
      <form data-form="ticket" data-id="${t ? t.id : ''}" class="stack" style="margin-top:14px">
        <label>Category
          <select name="category">${options}</select>
        </label>

        <label data-only="custom">Category name
          <input name="customLabel" maxlength="24" placeholder="e.g. Gym pass" value="${esc(v.customLabel)}">
        </label>

        <label>Title
          <input name="name" required maxlength="50" placeholder="e.g. 6E 234 or Dune Part Two" value="${esc(v.name)}">
        </label>

        <label>Date
          <input name="date" type="date" required value="${v.date}">
        </label>

        <div class="two">
          <label><span data-start-label>Start time</span>
            <input name="startTime" type="time" required value="${v.startTime}">
          </label>
          <label data-only="travel">End time
            <input name="endTime" type="time" value="${v.endTime}">
          </label>
        </div>

        <div class="two" data-only="travel">
          <label>From
            <input name="from" maxlength="40" placeholder="Mumbai" value="${esc(v.from)}">
          </label>
          <label>To
            <input name="to" maxlength="40" placeholder="Goa" value="${esc(v.to)}">
          </label>
        </div>

        <label>Subtext (optional)
          <input name="subtext" maxlength="80" placeholder="Seat, gate, screen, room…" value="${esc(v.subtext)}">
        </label>

        <label>Ticket link (optional)
          <input name="link" type="url" inputmode="url" placeholder="https://" value="${esc(v.link)}">
        </label>

        <label>Location link (optional)
          <input name="mapLink" type="url" inputmode="url" placeholder="Google Maps or Apple Maps link" value="${esc(v.mapLink)}">
        </label>

        <div class="qr-field">
          <span>QR code (optional)</span>
          <div class="qr-row">
            <button type="button" class="tk-btn" data-tk-act="qr-photo">Choose photo</button>
            <button type="button" class="tk-btn" data-tk-act="qr-camera">Scan with camera</button>
          </div>
          <p class="qr-status" data-qr-status>${v.qr ? 'QR code saved' : 'No QR code added'}</p>
          <input type="hidden" name="qr" value="${esc(v.qr)}">
          <button type="button" class="link" data-tk-act="qr-clear" ${v.qr ? '' : 'hidden'}>Remove QR code</button>
        </div>

        <button class="btn primary block">Save ticket</button>
      </form>`;
  }

  // Show only the fields that match the chosen category.
  function syncForm(form) {
    if (!form) return;
    const cat = form.elements.category.value;
    const info = CATEGORIES[cat] || CATEGORIES.custom;
    form.querySelectorAll('[data-only]').forEach((el) => {
      const key = el.dataset.only;
      const show = key === 'custom' ? cat === 'custom' : key === 'travel' ? info.travel : true;
      el.hidden = !show;
      el.querySelectorAll('input, select').forEach((input) => { input.disabled = !show; });
    });
    const startLabel = form.querySelector('[data-start-label]');
    if (startLabel) startLabel.textContent = info.travel ? 'Start time' : 'Time';
  }

  function openForm(t) {
    ctx.openSheet(formHTML(t));
    syncForm(document.querySelector('#sheetBody form[data-form="ticket"]'));
  }

  function setQR(text) {
    const form = document.querySelector('#sheetBody form[data-form="ticket"]');
    if (!form) return;
    form.elements.qr.value = text;
    form.querySelector('[data-qr-status]').textContent = text ? 'QR code saved' : 'No QR code added';
    form.querySelector('[data-tk-act="qr-clear"]').hidden = !text;
  }

  /* ---------- QR capture: photo or camera ---------- */
  function decodeFile(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1600;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = g.getImageData(0, 0, canvas.width, canvas.height);
      const code = window.jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' });
      URL.revokeObjectURL(url);
      if (code && code.data) {
        setQR(code.data);
        ctx.toast('QR code captured');
      } else {
        ctx.toast('No QR code found in that photo');
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      ctx.toast('That photo could not be opened');
    };
    img.src = url;
  }

  async function scanWithCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      ctx.toast('This browser cannot open the camera. Choose a photo instead.');
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
    } catch {
      ctx.toast('Camera access was blocked. Allow it in your settings, or choose a photo.');
      return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'scanner';
    overlay.innerHTML = `
      <div class="scan-wrap">
        <video playsinline muted></video>
        <div class="scan-frame"></div>
      </div>
      <p>Point the camera at the QR code</p>
      <button type="button" class="tk-btn" data-scan-cancel>Cancel</button>`;
    document.body.appendChild(overlay);

    const video = overlay.querySelector('video');
    video.srcObject = stream;
    try { await video.play(); } catch { /* the stream starts on its own on most devices */ }

    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d', { willReadFrequently: true });
    let active = true;

    const stop = () => {
      if (!active) return;
      active = false;
      stream.getTracks().forEach((track) => track.stop());
      overlay.remove();
    };

    overlay.querySelector('[data-scan-cancel]').addEventListener('click', stop);

    const scan = () => {
      if (!active) return;
      if (video.readyState >= 2 && video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        g.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = g.getImageData(0, 0, canvas.width, canvas.height);
        const code = window.jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' });
        if (code && code.data) {
          stop();
          setQR(code.data);
          ctx.toast('QR code captured');
          return;
        }
      }
      setTimeout(scan, 150);
    };
    scan();
  }

  /* ---------- Actions ---------- */
  async function removeTicket(id) {
    const state = ctx.getState();
    const ticket = state.tickets.find((t) => t.id === id);
    if (!ticket || !confirm(`Delete "${ticket.name}"?`)) return;
    state.tickets = state.tickets.filter((t) => t.id !== id);
    ctx.closeSheet();
    await ctx.save();
    ctx.render();
    ctx.toast('Ticket deleted');
  }

  function handleClick(e) {
    if (e.target.closest('a')) return false; // let links open normally
    const el = e.target.closest('[data-tk-act]');
    if (!el) return false;

    const id = el.dataset.id;
    const ticket = ctx.getState().tickets.find((t) => t.id === id);

    switch (el.dataset.tkAct) {
      case 'new': openForm(null); break;
      case 'open': if (ticket) ctx.openSheet(detailHTML(ticket)); break;
      case 'edit': if (ticket) openForm(ticket); break;
      case 'delete': removeTicket(id); break;
      case 'qr-photo': fileInput.click(); break;
      case 'qr-camera': scanWithCamera(); break;
      case 'qr-clear': setQR(''); break;
    }
    return true;
  }

  async function handleSubmit(form, e) {
    if (form.dataset.form !== 'ticket') return false;
    e.preventDefault();

    const d = new FormData(form);
    const text = (key) => String(d.get(key) || '').trim();
    const category = text('category') || 'custom';
    const info = CATEGORIES[category] || CATEGORIES.custom;

    const values = {
      category,
      customLabel: category === 'custom' ? text('customLabel') : '',
      name: text('name'),
      date: text('date'),
      startTime: text('startTime'),
      endTime: info.travel ? text('endTime') : '',
      from: info.travel ? text('from') : '',
      to: info.travel ? text('to') : '',
      subtext: text('subtext'),
      link: normalizeUrl(text('link')),
      mapLink: normalizeUrl(text('mapLink')),
      qr: text('qr') || null
    };

    if (category === 'custom' && !values.customLabel) {
      ctx.toast('Name your custom category');
      return true;
    }
    if (info.travel && (!values.from || !values.to)) {
      ctx.toast('Add both the start and the end place');
      return true;
    }
    if (values.link === null || values.mapLink === null) {
      ctx.toast('Links need to be valid web addresses');
      return true;
    }

    const tickets = ctx.getState().tickets;
    const existing = tickets.find((t) => t.id === form.dataset.id);
    if (existing) {
      Object.assign(existing, values);
    } else {
      tickets.push({ id: ctx.uid(), ...values, createdAt: Date.now() });
    }

    ctx.closeSheet();
    await ctx.save();
    ctx.render();
    ctx.toast('Ticket saved');
    return true;
  }

  function pageHTML() {
    const list = sorted(ctx.getState().tickets || []);
    const body = list.length
      ? `<div class="tk-stack">${list.map((t) => cardHTML(t, { interactive: true })).join('')}</div>`
      : '<div class="empty">No tickets yet. Save flights, trains, movies, hotel bookings, or any pass you want to open quickly.</div>';

    return `
      <section class="page-enter">
        <div class="page-head">
          <h1>Tickets</h1>
          <button class="btn primary" data-tk-act="new">New ticket</button>
        </div>
        ${body}
      </section>`;
  }

  /* ---------- Setup ---------- */
  function init(context) {
    ctx = context;
    if (!Array.isArray(ctx.getState().tickets)) ctx.getState().tickets = [];

    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.hidden = true;
    document.body.appendChild(fileInput);
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (file) decodeFile(file);
    });

    document.addEventListener('change', (e) => {
      if (e.target.name === 'category' && e.target.form?.dataset.form === 'ticket') {
        syncForm(e.target.form);
      }
    });
  }

  window.PlannerTickets = { init, pageHTML, handleClick, handleSubmit };
})();
