import { drawSticker } from './sticker.js';

import { STORE } from './catalog.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: STORE.currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const root = document.documentElement;

const state = {
  holiday: root.classList.contains('holiday'),
  variant: root.classList.contains('holiday') ? 'holiday' : 'original',
  pack: 1,
  qty: 1,
  bag: loadBag(),
};

let bottle = null;

// ---------- bag persistence ----------
function loadBag() {
  try { return JSON.parse(localStorage.getItem('dirks-bag')) || []; } catch { return []; }
}
function saveBag() {
  try { localStorage.setItem('dirks-bag', JSON.stringify(state.bag)); } catch { /* private mode */ }
}

// ---------- options UI ----------
function renderVariants() {
  const wrap = $('[data-variants]');
  wrap.innerHTML = '';
  for (const [id, v] of Object.entries(STORE.variants)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `variant variant--${id}`;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(state.variant === id));
    b.innerHTML = `
      <span class="variant__swatch" aria-hidden="true"></span>
      <span class="variant__text"><strong>${v.name}</strong><small>${v.blurb}</small></span>
      <span class="variant__price">${money(v.packs[1].price)}</span>
      ${v.badge ? `<span class="variant__badge">${v.badge}</span>` : ''}`;
    b.addEventListener('click', () => selectVariant(id));
    wrap.append(b);
  }
}

function renderPacks() {
  const wrap = $('[data-packs]');
  wrap.innerHTML = '';
  const v = STORE.variants[state.variant];
  for (const [n, p] of Object.entries(v.packs)) {
    const each = p.price / n;
    const save = Math.round((1 - each / v.packs[1].price) * 100);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pack';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(+n === state.pack));
    b.innerHTML = `<strong>${STORE.packLabels[n]}</strong><span>${money(p.price)}</span>${save > 0 ? `<em>save ${save}%</em>` : ''}`;
    b.addEventListener('click', () => { state.pack = +n; renderPacks(); renderAddPrice(); });
    wrap.append(b);
  }
}

function renderAddPrice() {
  const p = STORE.variants[state.variant].packs[state.pack].price * state.qty;
  $('[data-add-price]').textContent = money(p);
  $('[data-qty-out]').textContent = state.qty;
}

function selectVariant(id) {
  state.variant = id;
  renderVariants();
  renderPacks();
  renderAddPrice();
  if (bottle) {
    bottle.setHat(id === 'holiday');
    bottle.setSticker(id === 'holiday' ? 'holiday' : 'batch');
    bottle.nudge(5);
  }
}

// ---------- bag ----------
function addToBag() {
  const key = `${state.variant}:${state.pack}`;
  const line = state.bag.find((l) => l.key === key);
  if (line) line.qty += state.qty;
  else state.bag.push({ key, variant: state.variant, pack: state.pack, qty: state.qty });
  saveBag();
  renderBag(true);
  bottle?.nudge(9);
  state.qty = 1;
  renderAddPrice();
}

function lineTotal(l) { return STORE.variants[l.variant].packs[l.pack].price * l.qty; }

function renderBag(bump = false) {
  const list = $('[data-bag-items]');
  list.innerHTML = '';
  state.bag = state.bag.filter((l) => STORE.variants[l.variant]?.packs[l.pack] && l.qty > 0);
  for (const l of state.bag) {
    const v = STORE.variants[l.variant];
    const li = document.createElement('li');
    li.className = 'line';
    li.innerHTML = `
      <span class="line__dot line__dot--${l.variant}" aria-hidden="true"></span>
      <span class="line__name"><strong>${v.name}</strong> <small>${STORE.packLabels[l.pack]}</small></span>
      <span class="line__qty">
        <button type="button" aria-label="Remove one">−</button>
        <output>${l.qty}</output>
        <button type="button" aria-label="Add one">+</button>
      </span>
      <span class="line__price">${money(lineTotal(l))}</span>`;
    const [minus, plus] = $$('button', li);
    minus.addEventListener('click', () => { l.qty--; saveBag(); renderBag(); });
    plus.addEventListener('click', () => { l.qty++; saveBag(); renderBag(); });
    list.append(li);
  }
  const subtotal = state.bag.reduce((s, l) => s + lineTotal(l), 0);
  const count = state.bag.reduce((s, l) => s + l.qty * l.pack, 0);
  $('[data-subtotal]').textContent = money(subtotal);
  $('[data-bag-empty]').hidden = state.bag.length > 0;
  $('[data-checkout]').disabled = state.bag.length === 0;
  $('[data-bag-count]').textContent = count;
  const left = STORE.freeShippingAt - subtotal;
  $('[data-ship-note]').textContent = state.bag.length === 0 ? '' : left > 0 ? `${money(left)} to free shipping` : 'Free shipping unlocked 🔥';
  if (bump) {
    const bag = $('[data-bag]');
    bag.classList.remove('is-bumped'); void bag.offsetWidth; bag.classList.add('is-bumped');
    const pill = $('.bag-pill');
    pill.classList.remove('is-bumped'); void pill.offsetWidth; pill.classList.add('is-bumped');
  }
}

async function checkout() {
  const btn = $('[data-checkout]');
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Heating up…';
  try {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: state.bag.map(({ variant, pack, qty }) => ({ variant, pack, qty })) }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.url) { window.location.href = data.url; return; }
    showModal('Almost there', orderSummary() + `<p class="modal__note">${data.error || 'Online checkout is warming up.'} Nothing has been charged.</p>`);
  } catch {
    showModal('Almost there', orderSummary() + '<p class="modal__note">Couldn’t reach checkout. Check your connection and try again. Nothing has been charged.</p>');
  } finally {
    btn.textContent = label;
    btn.disabled = state.bag.length === 0;
  }
}

function orderSummary() {
  const rows = state.bag.map((l) => `<li>${l.qty} × ${STORE.variants[l.variant].name} (${STORE.packLabels[l.pack]}) <b>${money(lineTotal(l))}</b></li>`).join('');
  return `<ul class="modal__list">${rows}</ul>
    <p class="modal__total">Subtotal <b>${money(state.bag.reduce((s, l) => s + lineTotal(l), 0))}</b></p>`;
}

function showModal(title, html) {
  $('.modal__title').textContent = title;
  $('[data-modal-body]').innerHTML = html;
  $('[data-modal]').showModal();
}

// Back from Stripe: ?order=success clears the bag, ?order=cancelled keeps it.
function handleReturn() {
  const params = new URLSearchParams(location.search);
  const order = params.get('order');
  if (!order) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (order === 'success') {
    state.bag = []; saveBag(); renderBag();
    showModal('Order in!', '<p>Thanks! Your sauce is on its way. A receipt is headed to your inbox.</p><p class="modal__note">Baby, you like it HOT.</p>');
  }
}

// ---------- holiday theme ----------
const TICKER = {
  default: ['Small batch', 'All purpose', 'Handmade in Portland, Oregon', 'Baby, I like it HOT!', 'Distilled vinegar', 'Red pepper', 'Spices', 'Attitude'],
  holiday: ['Holiday run', 'Limited batch', 'Hats are back', 'Baby, it’s cold outside', 'Stocking stuffer', 'Handmade in Portland, Oregon', 'Baby, I like it HOT!'],
};

function renderTicker() {
  const words = TICKER[state.holiday ? 'holiday' : 'default'];
  const sep = state.holiday ? '❄' : '★';
  const run = words.map((w) => `<span>${w}</span><i>${sep}</i>`).join('');
  $('[data-ticker]').innerHTML = run + run + run + run;
}

function setHoliday(on, { pickVariant = true } = {}) {
  state.holiday = on;
  root.classList.toggle('holiday', on);
  try { localStorage.setItem('dirks-theme', on ? 'holiday' : 'default'); } catch { /* ignore */ }
  $('[data-theme-toggle]').setAttribute('aria-pressed', String(on));
  $('meta[name="theme-color"]').content = on ? '#0c6b3a' : '#fff200';
  renderTicker();
  snow.toggle(on);
  if (pickVariant) selectVariant(on ? 'holiday' : 'original');
}

// ---------- snow ----------
const snow = (() => {
  const c = $('[data-snow]');
  const g = c.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flakes = [], raf = 0, on = false, w = 0, h = 0, dpr = 1;
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = c.width = innerWidth * dpr; h = c.height = innerHeight * dpr;
    const n = Math.round(Math.min(160, innerWidth / 9));
    flakes = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: (1 + Math.random() * 2.6) * dpr,
      s: (0.4 + Math.random()) * dpr, d: Math.random() * Math.PI * 2,
    }));
  }
  function frame() {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (const f of flakes) {
      f.y += f.s; f.d += 0.01; f.x += Math.sin(f.d) * 0.4 * dpr;
      if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, Math.PI * 2); g.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  addEventListener('resize', () => { if (on) size(); });
  return {
    toggle(v) {
      on = v && !reduce;
      cancelAnimationFrame(raf);
      c.hidden = !on;
      if (on) { size(); frame(); } else g.clearRect(0, 0, w, h);
    },
  };
})();

// ---------- stickers (DOM copies of the bottle sticker) ----------
async function paintDomStickers() {
  for (const el of $$('[data-hero-sticker], [data-story-sticker]')) {
    el.innerHTML = '';
    for (const kind of ['batch', 'holiday']) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 512;
      cv.className = `sticker sticker--${kind}`;
      await drawSticker(cv, kind);
      el.append(cv);
    }
  }
}

// ---------- reveal on scroll ----------
function reveals() {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  $$('.reveal').forEach((el) => io.observe(el));
}

// ---------- 3D ----------
async function boot3D() {
  const host = $('[data-bottle]');
  try {
    const probe = document.createElement('canvas');
    if (!probe.getContext('webgl2') && !probe.getContext('webgl')) throw new Error('no webgl');
    const { createBottle } = await import('./bottle.js');
    bottle = await createBottle(host, { labelUrl: 'assets/img/label.webp' });
    host.classList.add('is-3d');
    bottle.setHat(state.variant === 'holiday');
    bottle.setSticker(state.variant === 'holiday' ? 'holiday' : 'batch');
  } catch (err) {
    console.warn('3D bottle unavailable, showing the label instead.', err);
    host.classList.add('is-flat');
  }
}

// ---------- wire up ----------
function init() {
  renderVariants();
  renderPacks();
  renderAddPrice();
  renderBag();
  renderTicker();
  setHoliday(state.holiday, { pickVariant: false });

  $$('[data-qty]').forEach((b) => b.addEventListener('click', () => {
    state.qty = Math.max(1, Math.min(24, state.qty + +b.dataset.qty));
    renderAddPrice();
  }));
  $('[data-add]').addEventListener('click', addToBag);
  $('[data-checkout]').addEventListener('click', checkout);
  $('[data-theme-toggle]').addEventListener('click', () => setHoliday(!state.holiday));
  $('[data-scroll-bag]').addEventListener('click', () => $('#bag').scrollIntoView({ behavior: 'smooth', block: 'center' }));
  $$('[data-pick-holiday]').forEach((a) => a.addEventListener('click', () => {
    if (!state.holiday) setHoliday(true); else selectVariant('holiday');
  }));
  $('[data-year]').textContent = new Date().getFullYear();
  handleReturn();

  reveals();
  paintDomStickers();
  boot3D();
}

init();
