// Page behaviour: nav border, cells that play in turn, panels that play on screen, bento pictures.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nav = document.getElementById('nav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Three-cell panels: side by side they take turns; stacked on a phone, the one in view plays. A hovered cell plays at once.
  const stacked = matchMedia('(max-width: 900px)');
  if (!reduced) document.querySelectorAll('[data-turns]').forEach((group) => {
    const cells = [...group.children];
    let turn = 0, timer = null;
    const play = (c) => { cells.forEach((el) => el.classList.remove('play')); void c.offsetWidth; c.classList.add('play'); };
    const next = () => { play(cells[turn]); turn = (turn + 1) % cells.length; timer = setTimeout(next, 4200); };
    const stop = () => { clearTimeout(timer); timer = null; cells.forEach((el) => el.classList.remove('play')); };
    new IntersectionObserver(([e]) => {
      if (stacked.matches) return;
      if (e.isIntersecting) { if (!timer) next(); } else stop();
    }, { threshold: .4 }).observe(group);
    const one = new IntersectionObserver((es) => es.forEach(({ target, isIntersecting }) => {
      if (stacked.matches) { if (isIntersecting) play(target); else target.classList.remove('play'); }
    }), { threshold: .6 });
    cells.forEach((c, i) => {
      one.observe(c);
      c.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !stacked.matches && !c.classList.contains('play')) { clearTimeout(timer); turn = i; next(); } });
    });
    stacked.addEventListener('change', () => { stop(); turn = 0; });
  });

  // Diagrams loop while they are on screen.
  if (!reduced) document.querySelectorAll('[data-onscreen]').forEach((el) => {
    new IntersectionObserver(([e]) => el.classList.toggle('play', e.isIntersecting), { threshold: .3 }).observe(el);
  });

  // Detail levels: the chips are real. They step through by themselves until someone uses them.
  {
    const panel = document.getElementById('detail-panel'), out = document.getElementById('dt-out');
    const chips = [...document.querySelectorAll('#dt-chips button')], comp = document.getElementById('dt-comp');
    let level = 1, timer = null, mine = false;
    const set = (l) => { level = l; out.dataset.level = l; chips.forEach((c, i) => c.setAttribute('aria-pressed', i === l)); };
    const stop = () => { clearInterval(timer); timer = null; };
    chips.forEach((c, i) => c.addEventListener('click', () => { mine = true; stop(); set(i); }));
    comp.addEventListener('click', () => {
      mine = true; stop();
      const on = comp.getAttribute('aria-checked') !== 'true';
      comp.setAttribute('aria-checked', on); out.classList.toggle('nocomp', !on);
    });
    if (!reduced) new IntersectionObserver(([e]) => {
      stop();
      if (e.isIntersecting && !mine) timer = setInterval(() => set((level + 1) % 4), 2400);
    }, { threshold: .4 }).observe(panel);
  }

  // Bento: tiles light under a mouse. Without hover, the tile crossing the middle of the screen lights instead.
  const feats = [...document.querySelectorAll('.feat')];
  document.querySelector('.feats').addEventListener('pointermove', (e) => {
    const card = e.target.closest('.feat');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
  feats.forEach((el) => {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') el.classList.add('play'); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') el.classList.remove('play'); });
  });
  if (matchMedia('(hover: none)').matches && !reduced) {
    const io = new IntersectionObserver((es) => es.forEach(({ target, isIntersecting }) => target.classList.toggle('play', isIntersecting)), { rootMargin: '-45% 0px -45% 0px' });
    feats.forEach((el) => io.observe(el));
  }

  // Each picture is a list of beats. A beat does one thing and returns the wait before the next; still() is the resting frame.
  const beats = (list, still) => { let n = 0; return { tick() { const ms = list[n](); n = (n + 1) % list.length; return ms; }, still() { n = 0; still(); } }; };
  const only = (els, i) => els.forEach((el, k) => el.classList.toggle('on', k === i));
  const drop = (pin) => { pin.classList.remove('off', 'drop'); void pin.offsetWidth; pin.classList.add('drop'); };
  const within = (box, el) => { const a = box.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height }; };

  const viz = {
    // The pointer visits three elements; each click drops a pin and adds a row to the list.
    review(box) {
      const pins = [...box.querySelectorAll('.pd-pin')], rows = [...box.querySelectorAll('.rv-list div')], cur = box.querySelector('.mcur');
      const spot = (i) => { const r = within(box, box.querySelector(pins[i].dataset.at)); return { x: r.x + r.w - (i === 1 ? 14 : 4), y: r.y + (i === 1 ? 24 : i ? 8 : r.h * .3) }; };
      const place = () => pins.forEach((p, i) => { const s = spot(i); p.style.left = `${s.x}px`; p.style.top = `${s.y}px`; });
      const move = (x, y) => { cur.style.transform = `translate(${x}px, ${y}px)`; };
      const rest = () => { const s = spot(2); move(s.x + 4, s.y + 16); };
      const visit = (i) => [
        () => { const s = spot(i); move(s.x, s.y); return 720; },
        () => { drop(pins[i]); rows[i].classList.remove('off'); return 620; },
      ];
      return beats([
        () => { place(); pins.forEach((p) => p.classList.add('off')); rows.forEach((r) => r.classList.add('off')); return 250; },
        ...visit(0), ...visit(1), ...visit(2),
        () => { rest(); return 2400; },
      ], () => { place(); pins.forEach((p) => p.classList.remove('off', 'drop')); rows.forEach((r) => r.classList.remove('off')); rest(); });
    },
    // Price, its card, the whole menu, and back down.
    walk(box) {
      const page = box.querySelector('.wk-page'), hl = box.querySelector('.mhl'), tag = box.querySelector('.mtag'), keys = [...box.querySelectorAll('kbd')];
      const names = ['span.price', 'div.bowl', 'section.menu'];
      const pick = (i) => {
        const r = within(page, page.querySelector(`.n${i}`)), pad = i ? 1 : 4;
        Object.assign(hl.style, { left: `${r.x - pad - 1}px`, top: `${r.y - pad - 1}px`, width: `${r.w + pad * 2}px`, height: `${r.h + pad * 2}px` });
        tag.textContent = names[i];
        tag.style.transform = `translate(${r.x - pad - 1}px, ${r.y - pad - 25}px)`;
      };
      const step = (k, i) => [
        () => { keys[k].classList.add('down'); return 140; },
        () => { pick(i); return 160; },
        () => { keys[k].classList.remove('down'); return 1000; },
      ];
      return beats([() => { pick(0); return 700; }, ...step(0, 1), ...step(0, 2), ...step(1, 1), ...step(1, 0)],
        () => { keys.forEach((k) => k.classList.remove('down')); pick(1); });
    },
    comp(box) {
      const rows = [...box.querySelectorAll('.cm-row')];
      return beats([0, 1, 2].map((i) => () => { only(rows, i); return 1300; }), () => only(rows, 1));
    },
    color(box) {
      const sw = [...box.querySelectorAll('.cl-sw i')], page = box.querySelector('.cl-page');
      const set = (i) => { only(sw, i); page.style.setProperty('--marker', sw[i].style.getPropertyValue('--m')); };
      return beats([1, 2, 3, 4, 5, 6, 0].map((i) => () => { set(i); return 850; }), () => set(0));
    },
    // Three keys go down one after another, then the toolbar comes up.
    keys(box) {
      const keys = [...box.querySelectorAll('kbd')], bar = box.querySelector('.tb');
      return beats([
        () => { bar.classList.add('off'); return 500; },
        ...keys.map((k) => () => { k.classList.add('down'); return 170; }),
        () => { bar.classList.remove('off'); return 260; },
        () => { keys.forEach((k) => k.classList.remove('down')); return 2000; },
      ], () => { bar.classList.remove('off'); keys.forEach((k) => k.classList.remove('down')); });
    },
    // Pinned, reloaded (the pins are gone from view), PinDrop opened (they drop back in).
    reload(box) {
      const pins = [...box.querySelectorAll('.pd-pin')], steps = [...box.querySelectorAll('li')];
      const off = () => pins.forEach((p) => p.classList.add('off'));
      return beats([
        () => { box.className = 'viz viz-reload ui open'; only(steps, 0); pins.forEach((p) => p.classList.remove('off', 'drop')); return 1100; },
        () => { box.classList.remove('open'); box.classList.add('load'); only(steps, 1); return 900; },
        () => { off(); box.classList.remove('load'); return 1200; },
        () => { box.classList.add('open'); only(steps, 2); return 350; },
        () => { drop(pins[0]); return 180; },
        () => { drop(pins[1]); return 2200; },
      ], () => { box.className = 'viz viz-reload ui open'; only(steps, 2); pins.forEach((p) => p.classList.remove('off', 'drop')); });
    },
    theme(box) {
      const chips = [...box.querySelectorAll('.th-chips span')], pop = box.querySelector('.mpop');
      const set = (i) => { only(chips, i); pop.classList.toggle('light', i === 1); };
      return beats([1, 0].map((i) => () => { set(i); return 1500; }), () => set(0));
    },
  };
  const cards = [...document.querySelectorAll('.feat[data-viz]')];
  const play = (card, on) => {
    if (on === card.vizOn) return;
    card.vizOn = on;
    clearTimeout(card.vizTimer);
    if (!on || reduced) { card.viz.still(); return; }
    const tick = () => { card.vizTimer = setTimeout(tick, card.viz.tick()); };
    tick();
  };
  cards.forEach((card) => {
    card.viz = viz[card.dataset.viz](card.querySelector('.viz'));
    card.viz.still();
    new MutationObserver(() => play(card, card.classList.contains('play'))).observe(card, { attributes: true, attributeFilter: ['class'] });
  });
  // Still frames are measured, so measure again once fonts have loaded and when the layout changes.
  const settle = () => cards.forEach((c) => { if (!c.vizOn) c.viz.still(); });
  document.fonts.ready.then(settle);
  addEventListener('resize', settle);
})();
