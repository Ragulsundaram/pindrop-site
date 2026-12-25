// Hero demo. Same flow and output as the extension: click an element, write a note, copy the prompt.
// buildMarkdown() follows src/overlay.js line for line. A guided cursor runs it until the visitor steps in.
(() => {
  const NS = window.__agentAnnotator;
  const $ = (s) => document.querySelector(s);
  const stage = $('#demo'), view = $('#demo-view'), shop = $('#demo-shop'), pd = $('#pd');
  const hl = $('.pd-hl'), tag = $('.pd-tag'), pinLayer = $('#pd-pins'), panel = $('#pd-panel'), bar = $('#pd-bar'), min = $('#pd-min');
  const prompt = $('#prompt'), out = $('#prompt-out'), copyBtn = $('#prompt-copy'), more = $('#prompt-more');

  const PATHS = {
    grip: '<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>',
    select: '<path d="M5 3l6 16 2.2-6.2L19 11z"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/>',
    check: '<path d="M5 12l4 4 10-10"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.8-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.6 1.6 0 00-1-1.5 1.6 1.6 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.8 1.6 1.6 0 00-1.5-1H3a2 2 0 110-4h.1a1.6 1.6 0 001.5-1 1.6 1.6 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3H9a1.6 1.6 0 001-1.5V3a2 2 0 114 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V9a1.6 1.6 0 001.5 1H21a2 2 0 110 4h-.1a1.6 1.6 0 00-1.5 1z"/>',
    collapse: '<path d="M9 6l6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  const COLORS = ['#7d6dff', '#2f80ed', '#14b8c4', '#22c55e', '#eab308', '#f59e0b', '#ef4444'];
  const icon = (n, s = 17) => `<svg class="i" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${PATHS[n]}</svg>`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const RANK = { compact: 0, standard: 1, detailed: 2, forensic: 3 };
  const HINT = { compact: 'Change, component, selector, text.', standard: 'Adds DOM path, sibling context, classes.', detailed: 'Adds attributes, key computed styles, box.', forensic: 'Everything, with the full computed style list.' };
  const KEY_STYLES = ['display', 'position', 'width', 'height', 'padding', 'margin', 'color', 'background-color', 'font-size', 'font-weight', 'border', 'border-radius'];

  let pins = [], picking = true, hidden = false, open = null, pop = null, isNew = false, detail = 'standard', components = true, theme = 'dark', shown = null, accent = COLORS[0];
  let touring = false; // true while the guided cursor, not the visitor, is using the demo

  // The small toolbars drawn further down the page use the same icons.
  document.querySelectorAll('[data-tb]').forEach((el) => {
    el.innerHTML = el.dataset.tb.split(' ').map((n) => (n === '|' ? '<u></u>' : `<span${n === 'select' ? ' class="on"' : ''}>${icon(n)}</span>`)).join('');
  });

  /* ---- toolbar ---- */
  const btn = (act, label, cls = '') => `<button type="button" class="ib ${cls}" data-act="${act}" data-tip="${label}" aria-label="${label}">${icon(act)}${act === 'list' ? '<span class="cbadge"></span>' : ''}</button>`;
  bar.innerHTML = `<span class="ib wide" aria-hidden="true">${icon('grip')}</span><span class="sep wide"></span>` +
    btn('select', 'Select element') + btn('eye', 'Show or hide pins') + btn('list', 'Annotations') + '<span class="sep wide"></span>' +
    btn('copy', 'Copy bundle') + btn('trash', 'Clear all') + btn('settings', 'Settings', 'last') + '<span class="sep wide"></span>' +
    btn('collapse', 'Collapse', 'wide last') + btn('close', 'Close', 'wide last');
  min.innerHTML = icon('list', 20) + '<span class="cbadge"></span>';
  const b = (act) => bar.querySelector(`[data-act="${act}"]`);

  function setPicking(on) {
    picking = on;
    shop.classList.toggle('picking', on);
    b('select').classList.toggle('on', on);
    b('select').setAttribute('aria-pressed', on);
    // In select mode the page's own blocks take keyboard focus, so Enter can pin them.
    shop.querySelectorAll('[data-pin]').forEach((e) => {
      if (e.tagName === 'BUTTON') return;
      if (on) { e.tabIndex = 0; e.setAttribute('role', 'button'); } else { e.removeAttribute('tabindex'); e.removeAttribute('role'); }
    });
    if (!on) highlight(null);
  }
  function setBar(state) { // open, small or closed
    bar.hidden = state !== 'open'; min.hidden = state !== 'small'; pinLayer.hidden = state === 'closed';
    $('#pd-ext').classList.toggle('on', state !== 'closed');
    if (state !== 'open') showPanel(null);
    if (state === 'closed') { closePop(); setPicking(false); }
  }

  /* ---- highlight ---- */
  const nameOf = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : '');
  const boxOf = (e) => { const r = e.getBoundingClientRect(), v = view.getBoundingClientRect(); return { x: r.left - v.left, y: r.top - v.top, w: r.width, h: r.height }; };
  function highlight(e) {
    hl.hidden = tag.hidden = !e;
    if (!e) return;
    const r = boxOf(e);
    Object.assign(hl.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    tag.textContent = nameOf(e);
    tag.style.top = Math.max(r.y, 20) + 'px';
    tag.style.left = Math.max(0, Math.min(r.x, view.clientWidth - tag.offsetWidth)) + 'px';
  }

  /* ---- pins ---- */
  // Positions are kept relative to the element, so pins follow it when the window is resized.
  const posOf = (a) => { const r = boxOf(a.el); return { x: r.x + r.w * a.fx, y: r.y + r.h * a.fy }; };
  function makePin(e, fx, fy, comment = '') {
    const hadRole = e.getAttribute('role');
    if (e.dataset.pin !== undefined) e.removeAttribute('role'); // added by this demo, not part of the shop
    const info = NS.getElementInfo(e);
    if (hadRole) e.setAttribute('role', hadRole);
    const a = { el: e, fx, fy, comment, name: nameOf(e), selector: NS.getSelector(e), component: e.closest('[data-c]')?.dataset.c, info };
    pins.push(a);
    return a;
  }
  // `dropped` is a pin that was just placed: it falls in, and its lines are written one by one.
  function render(dropped) {
    pinLayer.replaceChildren(...(hidden ? [] : pins.map((a, i) => {
      const p = document.createElement('button'), at = posOf(a);
      p.type = 'button';
      p.className = 'pd-pin' + (a === dropped ? ' drop' : '');
      p.textContent = i + 1;
      p.setAttribute('aria-label', `Pin ${i + 1}: ${a.comment || 'no note yet'}`);
      p.style.left = Math.max(12, Math.min(at.x, view.clientWidth - 12)) + 'px';
      p.style.top = Math.max(24, at.y) + 'px';
      p.addEventListener('click', () => { if (!pop) openPop(a, false); });
      return p;
    })));
    document.querySelectorAll('.pd .cbadge').forEach((c) => { c.textContent = pins.length; c.hidden = !pins.length; });
    if (shown === 'list') showPanel('list');
    renderPrompt(dropped);
  }

  /* ---- popover ---- */
  function openPop(a, fresh, focus = true) {
    closePop(); showPanel(null); highlight(null);
    open = a; isNew = fresh;
    pop = document.createElement('div');
    pop.className = 'pd-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', `Note for ${a.name}`);
    pop.innerHTML = `<div class="ph"><span class="nm">${esc(a.name)}${a.component ? ` · <span>&lt;${esc(a.component)}&gt;</span>` : ''}</span><button type="button" class="ib" data-x="cancel" aria-label="Close note">${icon('close', 14)}</button></div>
      <div class="pb"><textarea rows="3" aria-label="What change is needed?" placeholder="What change is needed?">${esc(a.comment)}</textarea></div>
      <div class="pf">${fresh ? '' : `<button type="button" class="abtn del" data-x="delete" aria-label="Delete pin">${icon('trash', 15)}</button>`}<span class="sp"></span><button type="button" class="abtn ghost" data-x="cancel">Cancel</button><button type="button" class="abtn go" data-x="save">${fresh ? 'Add' : 'Save'}</button></div>`;
    pd.append(pop);
    const before = a.comment, ta = pop.querySelector('textarea');
    ta.addEventListener('input', () => { a.comment = ta.value; note(a); });
    pop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); cancel(before); }
      else if (e.key === 'Enter' && !e.shiftKey && e.target === ta) { e.preventDefault(); commit(); }
    });
    pop.addEventListener('click', (e) => {
      const x = e.target.closest('[data-x]')?.dataset.x;
      if (x === 'save') commit(); else if (x === 'cancel') cancel(before); else if (x === 'delete') remove(a);
    });
    place();
    if (focus) ta.focus({ preventScroll: true });
  }
  function place() {
    if (!pop) return;
    const p = posOf(open), w = pop.offsetWidth, h = pop.offsetHeight, W = view.clientWidth, H = view.clientHeight;
    let left = p.x + 14, top = p.y;
    if (left + w > W - 8) left = p.x - w - 14;
    // No room on either side (phones): sit below the pin
    if (left < 8) { left = Math.max(8, Math.min(p.x - w / 2, W - w - 8)); top = p.y + 12; }
    pop.style.left = left + 'px';
    pop.style.top = Math.max(8, Math.min(top, H - h - 76)) + 'px';
  }
  function closePop() { pop?.remove(); pop = open = null; }
  function backTo(e) { if (!touring && e.matches('button,[tabindex]')) e.focus({ preventScroll: true }); }
  function commit() {
    if (!open) return;
    if (!open.comment.trim()) {
      pop.classList.remove('shake'); void pop.offsetWidth; pop.classList.add('shake');
      pop.querySelector('textarea').focus();
      return;
    }
    const a = open; closePop(); render(); backTo(a.el);
    say(`Pin ${pins.indexOf(a) + 1} saved`);
  }
  function cancel(before) {
    const a = open;
    if (isNew) return remove(a);
    a.comment = before; closePop(); render(); backTo(a.el);
  }
  function remove(a) { pins = pins.filter((p) => p !== a); closePop(); render(); backTo(a.el); }

  /* ---- list and settings ---- */
  function showPanel(which) {
    shown = which; panel.hidden = !which;
    ['list', 'settings'].forEach((n) => { b(n).classList.toggle('on', n === which); b(n).setAttribute('aria-expanded', n === which); });
    if (which === 'list') {
      panel.innerHTML = '<h4>Annotations</h4>' + (pins.length ? '<div class="pd-list">' + pins.map((a, i) => `<button type="button" data-i="${i}"><i>${i + 1}</i><span><b>${esc(a.comment || '(no note)')}</b><small>${components && a.component ? `&lt;${esc(a.component)}&gt; ` : ''}${esc(a.selector)}</small></span></button>`).join('') + '</div>' : '<p class="pd-empty">No annotations yet. Click an element.</p>');
    } else if (which === 'settings') {
      const chips = (key, all, cur) => `<div class="chips">${all.map((v) => `<button type="button" data-${key}="${v}" aria-pressed="${v === cur}">${v}</button>`).join('')}</div>`;
      panel.innerHTML = `<h4>Settings</h4><div class="srow">Output detail${chips('detail', Object.keys(RANK), detail)}<small>${HINT[detail]}</small></div>
        <div class="srow flex">Include component names<button type="button" class="toggle" role="switch" aria-checked="${components}" aria-label="Include component names" data-comp></button></div>
        <div class="srow">Marker color<div class="swatches">${COLORS.map((c, i) => `<button type="button" data-color="${c}" style="--m:${c}" aria-pressed="${c === accent}" aria-label="Color ${i + 1}"></button>`).join('')}</div></div>
        <div class="srow">Appearance${chips('theme', ['dark', 'light'], theme)}</div>`;
    }
  }
  panel.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if (d.i) return openPop(pins[d.i], false);
    if (d.detail) detail = d.detail;
    if (d.theme) { theme = d.theme; pd.classList.toggle('light', theme === 'light'); }
    if (d.color) { accent = d.color; pd.style.setProperty('--marker', accent); }
    if ('comp' in d) components = !components;
    showPanel('settings'); renderPrompt();
    if (!touring) panel.querySelector(d.detail ? `[data-detail="${d.detail}"]` : d.theme ? `[data-theme="${d.theme}"]` : d.color ? `[data-color="${d.color}"]` : '[data-comp]').focus();
  });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const n = shown; showPanel(null); b(n).focus(); } });

  bar.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'select') setPicking(!picking);
    else if (act === 'eye') { hidden = !hidden; b('eye').classList.toggle('on', hidden); render(); }
    else if (act === 'list' || act === 'settings') { closeOrCommit(); showPanel(shown === act ? null : act); }
    else if (act === 'copy') copy();
    else if (act === 'trash') { pins = []; closePop(); render(); say('All pins cleared'); }
    else if (act === 'collapse') { closeOrCommit(); setBar('small'); min.focus(); }
    else if (act === 'close') { closeOrCommit(); setBar('closed'); }
  });
  min.addEventListener('click', () => { setBar('open'); b('collapse').focus(); });
  $('#pd-ext').addEventListener('click', () => { if (bar.hidden) { setBar('open'); setPicking(true); } else setPicking(!picking); });
  function closeOrCommit() { if (!pop) return; if (open.comment.trim()) { closePop(); render(); } else remove(open); }

  /* ---- picking ---- */
  shop.addEventListener('mousemove', (e) => { if (picking && !pop) highlight(e.target === shop ? null : e.target); });
  shop.addEventListener('mouseleave', () => highlight(null));
  shop.addEventListener('focusin', (e) => { if (picking && !pop && e.target.matches(':focus-visible')) highlight(e.target); });
  shop.addEventListener('focusout', () => highlight(null));
  function pick(e, fx, fy) { const a = makePin(e, fx, fy); render(a); openPop(a, true, !touring); }
  shop.addEventListener('click', (e) => {
    if (pop) { // like the extension: a click outside saves the note, or shakes if it is empty
      e.preventDefault(); commit(); return;
    }
    if (!picking) {
      const s = e.target.closest('[data-finish]');
      if (s) { shop.style.setProperty('--finish', s.dataset.finish); shop.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === s)); }
      return;
    }
    if (e.target === shop) return;
    const byKey = e.detail === 0, r = e.target.getBoundingClientRect();
    pick(e.target, byKey ? .5 : (e.clientX - r.left) / r.width, byKey ? .5 : (e.clientY - r.top) / r.height);
  });
  shop.addEventListener('keydown', (e) => {
    if (picking && !pop && (e.key === 'Enter' || e.key === ' ') && e.target.tagName !== 'BUTTON') { e.preventDefault(); pick(e.target, .5, .5); }
  });

  /* ---- prompt ---- */
  function buildMarkdown() {
    const lvl = RANK[detail], L = [];
    L.push(`# UI Change Request (${pins.length} element${pins.length === 1 ? '' : 's'})`);
    L.push('Page: https://halden.example/lamps/arc');
    L.push(`Captured: ${new Date().toISOString()} · Detail: ${detail}`, '');
    pins.forEach((a, i) => {
      const f = a.info, c = f.context;
      L.push(`## Element ${i + 1}`);
      L.push(`- Change: ${a.comment.trim() || '(none provided)'}`);
      if (components && a.component) L.push(`- Component: <${a.component}> (react, best-effort)`);
      L.push(`- Selector: \`${a.selector}\``);
      if (lvl >= 1 && f.domPath) L.push(`- DOM Path: ${f.domPath}`);
      if (f.text) L.push(`- Text: "${f.text}"`);
      if (lvl >= 1) {
        const cp = [];
        if (c.before) cp.push(`before: "${c.before}"`);
        if (c.after) cp.push(`after: "${c.after}"`);
        if (c.siblingCount > 1) cp.push(`${c.siblingCount} similar siblings`);
        if (cp.length) L.push(`- Context: ${cp.join(' · ')}`);
        if (f.classes) L.push(`- Classes: ${f.classes}`);
      }
      if (lvl >= 2) {
        const at = Object.entries(f.attributes);
        if (at.length) L.push(`- Attributes: ${at.map(([k, v]) => `${k}="${v}"`).join(', ')}`);
        const st = Object.entries(f.styles).filter(([k]) => lvl >= 3 || KEY_STYLES.includes(k));
        if (st.length) L.push(`- Computed: ${st.map(([k, v]) => `${k}: ${v}`).join('; ')}`);
        L.push(`- Box: ${f.box.w}×${f.box.h} at (${f.box.x}, ${f.box.y})`);
      }
      L.push('');
    });
    L.push('---', 'Locate each element in the codebase — grep the Component name first, then the selector, classes, or text — and apply the requested Change.');
    return L.join('\n');
  }
  function renderPrompt(dropped) {
    copyBtn.disabled = b('copy').disabled = !pins.length;
    if (!pins.length) { out.innerHTML = '<p class="m">Click something on the page. The prompt builds up here.</p>'; more.hidden = true; prompt.classList.remove('cut', 'all'); out.scrollTop = 0; return; }
    let el = 0, n = 0;
    out.innerHTML = buildMarkdown().split('\n').map((l) => {
      if (/^## Element/.test(l)) el += 1;
      if (l === '---') el = 0;
      const isNew = dropped && (pins.length === 1 || (el && pins[el - 1] === dropped));
      const m = l.match(/^(- [\w ]+:)(.*)$/), at = isNew ? ` class="new" style="--i:${n++}"` : '';
      if (/^#/.test(l)) return `<p${at}><span class="h"${/^##/.test(l) ? ` data-el="${el}"` : ''}>${esc(l)}</span></p>`;
      if (m) return `<p${at}><span class="k">${m[1]}</span><span${m[1] === '- Change:' ? ` class="chg" data-chg="${el}"` : ''}>${esc(m[2])}</span></p>`;
      return `<p${at}><span class="m">${esc(l)}</span></p>`;
    }).join('');
    fit();
    // Keep the element being written in view
    if (dropped && !prompt.classList.contains('all')) follow(pins.indexOf(dropped) + 1);
  }
  function follow(i) {
    const p = out.querySelector(`[data-el="${i}"]`)?.parentElement;
    if (p) out.scrollTo({ top: i === 1 ? 0 : p.offsetTop - 14, behavior: 'smooth' });
  }
  // Typing changes one line, so only that line is redrawn
  function note(a) {
    const c = out.querySelector(`[data-chg="${pins.indexOf(a) + 1}"]`);
    if (c) c.textContent = ` ${a.comment.trim() || '(none provided)'}`;
  }
  function fit() {
    if (!pins.length) return;
    const all = prompt.classList.contains('all'), cut = !all && out.scrollHeight > out.clientHeight + 2;
    if (all) out.scrollTop = 0;
    more.hidden = !all && !cut;
    prompt.classList.toggle('cut', cut);
  }
  more.addEventListener('click', () => {
    const all = prompt.classList.toggle('all');
    more.textContent = all ? 'Show less' : 'Show all';
    more.setAttribute('aria-expanded', all);
    fit();
  });
  async function copy() {
    if (!pins.length) return;
    let ok = true;
    // The guided cursor only shows the button working. It never touches the visitor's clipboard.
    if (!touring) try { await navigator.clipboard.writeText(buildMarkdown()); } catch { ok = false; }
    copyBtn.textContent = ok ? 'Copied' : 'Not copied';
    if (ok) { copyBtn.classList.add('done'); prompt.classList.remove('sent'); void prompt.offsetWidth; prompt.classList.add('sent'); }
    if (ok) { b('copy').innerHTML = icon('check'); b('copy').classList.add('on'); }
    say(ok ? 'Prompt copied' : 'The browser blocked the copy');
    setTimeout(() => { copyBtn.textContent = 'Copy'; copyBtn.classList.remove('done'); prompt.classList.remove('sent'); b('copy').innerHTML = icon('copy'); b('copy').classList.remove('on'); }, 1400);
  }
  copyBtn.addEventListener('click', copy);
  function say(t) { if (!touring) $('#demo-live').textContent = t; }

  /* ---- phones: one side at a time ---- */
  const phone = matchMedia('(max-width: 700px)');
  const setView = (v) => {
    stage.dataset.view = v;
    stage.querySelectorAll('.mnav button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.v === v));
  };
  stage.querySelectorAll('.mnav button').forEach((x) => x.addEventListener('click', () => setView(x.dataset.v)));

  /* ---- guided cursor ---- */
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const you = stage.querySelector('.cursor.you');
  const NOTES = [
    ['.product-title', .99, .14, 'Use the serif from the journal pages'],
    ['.add-to-cart', .95, .34, 'Make this full width and show the price'],
    ['.gallery-tag', .94, .3, 'Say which finish this is'],
  ];
  function reset() {
    closePop(); showPanel(null); highlight(null);
    pins = []; hidden = false; b('eye').classList.remove('on'); detail = 'standard'; components = true;
    setBar('open'); setPicking(true); render(); setView('page');
  }
  // The still frame: what the demo looks like before it moves, and with reduced motion
  function still() {
    reset();
    NOTES.slice(0, 2).forEach(([q, fx, fy, t]) => makePin(shop.querySelector(q), fx, fy, t));
    render();
  }

  const STOP = Symbol('stop');
  let run = 0, idle = null, onScreen = false, own = false, typing = '';
  let px = null, py = null, kind = 'mouse';
  const pointerInside = () => {
    if (kind !== 'mouse' || px === null) return false;
    const r = stage.getBoundingClientRect();
    return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
  };
  async function tour(id) {
    const wait = (ms) => new Promise((res, rej) => setTimeout(() => (id === run ? res() : rej(STOP)), ms));
    const go = async (el, fx = .5, fy = .55) => {
      const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect();
      you.style.transform = `translate(${r.left - s.left + r.width * fx}px, ${r.top - s.top + r.height * fy}px)`;
      await wait(820);
    };
    const press = async (el, fn) => {
      el.classList.add('hov'); await wait(240);
      you.classList.add('clicking'); el.classList.add('press'); await wait(130);
      you.classList.remove('clicking'); el.classList.remove('press', 'hov'); fn();
    };
    const look = async (ms) => { if (phone.matches) { setView('prompt'); await wait(ms); setView('page'); await wait(450); } };
    for (;;) {
      reset(); await wait(500);
      for (const [q, fx, fy, text] of phone.matches ? NOTES.slice(0, 2) : NOTES) {
        const el = shop.querySelector(q);
        await go(el, fx, fy);
        highlight(el); await wait(480);
        you.classList.add('clicking'); await wait(130); you.classList.remove('clicking');
        typing = text; pick(el, fx, fy); await wait(260);
        const ta = pop.querySelector('textarea');
        await go(ta, .8, .75);
        for (let i = 1; i <= text.length; i++) { ta.value = open.comment = text.slice(0, i); note(open); await wait(26); }
        typing = '';
        const add = pop.querySelector('[data-x="save"]');
        await go(add); await press(add, commit);
        await wait(350); await look(2400);
      }
      await go(b('list')); await press(b('list'), () => b('list').click()); await wait(1300);
      await go(b('copy')); await press(b('copy'), () => { showPanel(null); copy(); });
      if (phone.matches) { setView('prompt'); await wait(1600); }
      out.scrollTo({ top: 0, behavior: 'smooth' });
      await wait(3000);
    }
  }
  function stopTour() {
    clearTimeout(idle);
    if (!touring) return;
    run += 1; touring = false;
    stage.classList.remove('touring'); you.classList.remove('clicking');
    stage.querySelectorAll('.hov, .press').forEach((x) => x.classList.remove('hov', 'press'));
    // Leave the visitor with a finished note, not half a sentence
    if (pop && typing) { pop.querySelector('textarea').value = open.comment = typing; note(open); }
    typing = '';
  }
  function startTour() {
    if (touring || !onScreen || pointerInside() || stage.contains(document.activeElement)) return;
    stage.classList.remove('user-in', 'picked'); stage.classList.add('touring');
    touring = true; own = false;
    tour(++run).catch((e) => { if (e !== STOP) throw e; });
  }
  // A quick look hands back fast. Someone who made their own pins gets longer before they are replaced.
  const resumeSoon = () => { clearTimeout(idle); idle = setTimeout(startTour, own || kind !== 'mouse' ? 12000 : 1200); };

  setPicking(true);
  document.fonts.ready.then(() => { if (!touring && !own) still(); });
  new ResizeObserver(() => { render(); place(); }).observe(view);
  stage.addEventListener('click', (e) => { if (e.isTrusted) { own = true; stage.classList.add('picked'); } });
  if (!reduced) {
    { const s = stage.getBoundingClientRect(); you.style.transform = `translate(${s.width * .3}px, ${s.height * .7}px)`; }
    document.addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; kind = e.pointerType; }, { passive: true });
    stage.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse') return; kind = 'mouse'; stopTour(); stage.classList.add('user-in'); });
    stage.addEventListener('pointerleave', () => { stage.classList.remove('user-in'); resumeSoon(); });
    stage.addEventListener('pointerdown', (e) => { kind = e.pointerType; });
    // On touch, a tap takes over. A swipe that scrolls the page does not.
    stage.addEventListener('click', (e) => { if (!e.isTrusted) return; if (kind !== 'mouse') { stopTour(); resumeSoon(); } }, true);
    stage.addEventListener('focusin', () => { if (!touring || document.activeElement.matches(':focus-visible')) stopTour(); });
    stage.addEventListener('focusout', () => { if (!pointerInside()) resumeSoon(); });
    window.addEventListener('scroll', () => { if (!touring && !pointerInside()) { stage.classList.remove('user-in'); if (!own) resumeSoon(); } }, { passive: true });
    phone.addEventListener('change', () => { stopTour(); setView('page'); startTour(); });
    new IntersectionObserver(([e]) => stage.classList.toggle('offscreen', !e.isIntersecting)).observe(stage);
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) startTour(); else stopTour(); }, { threshold: .3 }).observe(view);
  }
})();
