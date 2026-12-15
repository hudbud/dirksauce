import { drawSticker } from './sticker.js';
import { STORE } from './catalog.js';
import { initPay } from './pay.js';
import { initStripe } from './stripe-pay.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: STORE.currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const root = document.documentElement;

const inStock = (id) => !!STORE.variants[id] && !STORE.variants[id].soldOut;
// what to show first: the gift box in holiday mode, unless it's sold out
const defaultPick = (holiday) => (holiday && inStock('holiday') ? 'holiday' : 'batch17');
const state = {
  holiday: root.classList.contains('holiday'),
  variant: defaultPick(root.classList.contains('holiday')),
  qty: 1,
  bag: loadBag(),
};


// ---------- bag persistence ----------
function loadBag() {
  try { return JSON.parse(localStorage.getItem('dirks-order')) || []; } catch { return []; }
}
function saveBag() {
  try { localStorage.setItem('dirks-order', JSON.stringify(state.bag)); } catch { /* private mode */ }
}
// one reference per order attempt, so clicking "Email my order" twice saves one row
function orderRef() {
  let ref = null;
  try { ref = localStorage.getItem('dirks-order-ref'); } catch { /* ignore */ }
  if (!ref) {
    ref = crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    try { localStorage.setItem('dirks-order-ref', ref); } catch { /* ignore */ }
  }
  return ref;
}
function who() {
  const val = (k) => ($(`[data-who="${k}"]`)?.value || '').trim();
  return { name: val('name'), contact: val('contact') };
}
// save the order to our little database as the email opens, in case it never gets sent
function recordOrder() {
  if (!state.bag.length) return;
  const payload = JSON.stringify({
    ref: orderRef(), holiday: state.holiday, ...who(),
    items: state.bag.map((l) => ({ variant: l.variant, qty: l.qty })),
  });
  try {
    const blob = new Blob([payload], { type: 'application/json' });
    if (navigator.sendBeacon && navigator.sendBeacon('/api/order', blob)) return;
  } catch { /* fall through */ }
  fetch('/api/order', { method: 'POST', body: payload, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {});
}

// ---------- options UI ----------
// in holiday mode every bottle wears the limited 2026 holiday label
const badgeFor = (v) => (v.soldOut ? 'Sold out' : v.badge || (state.holiday && v.holidayBadge) || '');
function renderVariants() {
  const wrap = $('[data-variants]');
  wrap.innerHTML = '';
  for (const [id, v] of Object.entries(STORE.variants)) {
    // the card picks the sauce (and shows its bottle); the + adds one straight to the order
    const b = document.createElement('div');
    b.className = `variant variant--${id}${v.soldOut ? ' is-soldout' : ''}`;
    b.tabIndex = 0;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(state.variant === id));
    b.innerHTML = `
      <button type="button" class="variant__add" ${v.soldOut ? 'disabled aria-label="' + v.name + ' is sold out"' : `aria-label="Add one ${v.name} to your order"`}><span class="variant__plus" aria-hidden="true"></span></button>
      <span class="variant__text"><strong>${v.name}</strong><small>${v.blurb}</small></span>
      <span class="variant__price">${money(v.price)} · ${v.size}</span>
      ${badgeFor(v) ? `<span class="variant__badge">${badgeFor(v)}</span>` : ''}`;
    b.addEventListener('click', () => selectVariant(id));
    b.addEventListener('keydown', (e) => {
      if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectVariant(id); }
    });
    $('.variant__add', b).addEventListener('click', (e) => {
      e.stopPropagation();
      quickAdd(id);
    });
    wrap.append(b);
  }
}

function renderAddPrice() {
  const p = STORE.variants[state.variant].price * state.qty;
  const soldOut = !inStock(state.variant);
  const add = $('[data-add]');
  add.disabled = soldOut;
  add.firstChild.textContent = soldOut ? 'Sold out ' : 'Add to order ';
  $('[data-add-price]').hidden = soldOut;
  $('[data-add-price]').textContent = money(p);
  $('[data-qty-out]').textContent = state.qty;
}

function selectVariant(id) {
  state.variant = id;
  // update the cards in place (rebuilding them would swap out the + mid-tap)
  $$('[data-variants] .variant').forEach((el) => el.setAttribute('aria-checked', String(el.classList.contains(`variant--${id}`))));
  renderAddPrice();
  showShot(id);
}

// ---------- bag ----------
// the + on a sauce card: one of it, straight into the order
function quickAdd(id) {
  if (!inStock(id)) return;
  const line = state.bag.find((l) => l.variant === id);
  if (line) line.qty += 1;
  else state.bag.push({ variant: id, qty: 1 });
  saveBag();
  if (state.variant !== id) selectVariant(id);
  renderBag(true);
  bumpShot();
  const btn = $(`.variant--${id} .variant__add`);
  if (btn) {
    btn.classList.remove('is-added'); void btn.offsetWidth; // restart the pop on repeat taps
    btn.classList.add('is-added');
    clearTimeout(btn._t);
    btn._t = setTimeout(() => btn.classList.remove('is-added'), 900);
  }
}
function addToBag() {
  if (!inStock(state.variant)) return;
  const line = state.bag.find((l) => l.variant === state.variant);
  if (line) line.qty += state.qty;
  else state.bag.push({ variant: state.variant, qty: state.qty });
  saveBag();
  renderBag(true);
  bumpShot();
  state.qty = 1;
  renderAddPrice();
}

function lineTotal(l) { return STORE.variants[l.variant].price * l.qty; }

function renderBag(bump = false) {
  const list = $('[data-bag-items]');
  list.innerHTML = '';
  const before = state.bag.length;
  state.bag = state.bag.filter((l) => inStock(l.variant) && l.qty > 0);
  if (state.bag.length !== before) saveBag(); // e.g. something sold out since it was added
  for (const l of state.bag) {
    const v = STORE.variants[l.variant];
    const li = document.createElement('li');
    li.className = 'line';
    li.innerHTML = `
      <span class="line__dot line__dot--${l.variant}" aria-hidden="true"></span>
      <span class="line__name"><strong>${v.name}</strong> <small>${v.size}</small></span>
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
  const count = state.bag.reduce((s, l) => s + l.qty, 0);
  $('[data-subtotal]').textContent = money(subtotal);
  $('[data-bag-empty]').hidden = state.bag.length > 0;
  $('[data-bag-count]').textContent = count;
  const btn = $('[data-email-order]');
  if (state.bag.length) {
    btn.href = mailto(`Order: Dirk's Hot Sauce (${count} bottle${count === 1 ? '' : 's'})`, orderEmailBody(subtotal));
    btn.removeAttribute('aria-disabled');
  } else {
    btn.removeAttribute('href');
    btn.setAttribute('aria-disabled', 'true');
    try { localStorage.removeItem('dirks-order-ref'); } catch { /* ignore */ } // empty bag: next order is a new one
  }
  pay?.update();
  if (bump) {
    const bag = $('[data-bag]');
    bag.classList.remove('is-bumped'); void bag.offsetWidth; bag.classList.add('is-bumped');
    const pill = $('.bag-pill');
    pill.classList.remove('is-bumped'); void pill.offsetWidth; pill.classList.add('is-bumped');
  }
}

// ---------- Square checkout ----------
// When the Worker has Square set up, the order button makes a Square payment link and goes there.
// If that fails for any reason, the button falls back to opening the order email.
let squareOn = false;
let pay = null; // on-site checkout panel + Apple Pay (pay.js), when Square's SDK is set up
async function squareCheckout(e) {
  if (!squareOn || !state.bag.length) return recordOrder();
  e.preventDefault();
  if (pay) { pay.open(); return; }
  return hostedCheckout();
}
// Square's own checkout page (also the fallback if the on-site panel can't load)
async function hostedCheckout() {
  const btn = $('[data-email-order]');
  if (btn.classList.contains('is-busy')) return;
  btn.classList.add('is-busy');
  btn.textContent = 'Opening checkout…';
  try {
    const want = new URLSearchParams(location.search).get('pay');
    const res = await fetch(`/api/checkout${want ? `?pay=${encodeURIComponent(want)}` : ''}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ref: orderRef(), holiday: state.holiday, items: state.bag.map((l) => ({ variant: l.variant, qty: l.qty })) }),
    });
    if (!res.ok) throw new Error(res.status);
    const { url } = await res.json();
    location.href = url;
    setTimeout(() => { btn.classList.remove('is-busy'); btn.textContent = 'Check out →'; }, 4000);
  } catch {
    btn.classList.remove('is-busy');
    btn.textContent = 'Email my order →';
    squareOn = false;
    document.documentElement.classList.remove('checkout');
    location.href = btn.href; // the mailto fallback
  }
}
async function setupCheckout() {
  let config;
  try {
    // ?pay=stripe tries Stripe before it's the default (for testing on the live site)
    const want = new URLSearchParams(location.search).get('pay');
    const res = await fetch(`/api/checkout${want ? `?pay=${encodeURIComponent(want)}` : ''}`, { cache: 'no-store' });
    config = res.ok && await res.json();
    if (!config?.square && !config?.stripe) return;
  } catch { return; }
  squareOn = true;
  document.documentElement.classList.add('checkout');
  $('[data-email-order]').textContent = 'Check out →';
  const start = config.stripe ? initStripe : initPay;
  pay = await start(config, {
    bag: () => state.bag,
    holiday: () => state.holiday,
    ref: orderRef,
    lines: () => state.bag.map((l) => {
      const v = STORE.variants[l.variant];
      const label = state.holiday && l.variant !== 'holiday' ? `${v.name} (holiday label)` : v.name;
      return { name: label, qty: l.qty, total: lineTotal(l) };
    }),
    paid: () => {
      state.bag = []; saveBag();
      try { localStorage.removeItem('dirks-order-ref'); } catch { /* ignore */ }
      renderBag();
    },
    fallback: hostedCheckout, // Stripe's or Square's hosted checkout page
  }).catch((err) => { console.error('On-site checkout could not start:', err); return null; });
  if (pay) document.documentElement.classList.add('pay-onsite');
  if (config.stripe) {
    $('[data-pay-hosted]').textContent = 'Use Stripe’s checkout page';
    $('[data-pay-provider]').textContent = 'Stripe';
  }
}
// back from a paid Square checkout: empty the bag and say thanks
function handlePaid() {
  const url = new URL(location.href);
  if (!url.searchParams.has('paid')) return;
  state.bag = []; saveBag();
  try { localStorage.removeItem('dirks-order-ref'); } catch { /* ignore */ }
  url.searchParams.delete('paid');
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  const note = $('[data-paid]');
  if (note) note.hidden = false;
}

// ---------- email ordering ----------
function mailto(subject, body = '') {
  return `mailto:${STORE.orderEmail}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
}

function orderEmailBody(subtotal) {
  const lines = state.bag.map((l) => {
    const v = STORE.variants[l.variant];
    return `- ${l.qty} x ${v.name} (${v.size}): ${money(lineTotal(l))}`;
  });
  return [
    "Hi Dirk's!",
    '',
    "I'd like to order:",
    ...lines,
    '',
    `Subtotal: ${money(subtotal)} (before shipping)`,
    '',
    `Name: ${who().name}`,
    'Shipping address:',
    `Email or phone: ${who().contact}`,
    '',
    'Thanks!',
  ].join('\n');
}

// ---------- holiday theme ----------
const TICKER = {
  default: ['Hot and sweet like Dirk', 'Made in single batches', 'Handcrafted in Portland, Oregon', 'Baby, I like it HOT!', 'All natural ingredients', 'Batch 17 is here'],
  holiday: ['Holiday run', 'Limited batch', 'Hats are back', 'Baby, it’s cold outside', 'Hot and sweet like Dirk', 'Handcrafted in Portland, Oregon', 'Baby, I like it HOT!'],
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
  
  renderTicker();
  snow.toggle(on);
  if (pickVariant) selectVariant(defaultPick(on));
}

// ---------- holiday speckles (the Christmas-run speckle pattern, falling) ----------
const SPECKLE = ['#e0143c', '#0a9b4b', '#ffc21a', '#e0143c', '#0a9b4b'];
const snow = (() => {
  const c = $('[data-snow]');
  const g = c.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flakes = [], raf = 0, on = false, w = 0, h = 0, dpr = 1;
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = c.width = innerWidth * dpr; h = c.height = innerHeight * dpr;
    const n = Math.round(Math.min(110, innerWidth / 13));
    flakes = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: (1 + Math.random() * 2.6) * dpr,
      s: (0.4 + Math.random()) * dpr, d: Math.random() * Math.PI * 2,
      c: SPECKLE[Math.floor(Math.random() * SPECKLE.length)],
    }));
  }
  function frame() {
    g.clearRect(0, 0, w, h);
    g.globalAlpha = 0.8;
    for (const f of flakes) {
      g.fillStyle = f.c;
      f.y += f.s; f.d += 0.01; f.x += Math.sin(f.d) * 0.4 * dpr;
      if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, Math.PI * 2); g.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  addEventListener('resize', () => { if (on) size(); });
  return {
    toggle(v) {
      on = v && !reduce && !isStill();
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

// ---------- the bottle (cut-outs of the product renders) ----------
// What the hero shows for a pick: the gift box is both bottles; in holiday mode (or for the gift box)
// the bottles wear the holiday labels and Santa hats.
function lookFor(variant) {
  const holiday = state.holiday || variant === 'holiday';
  const model = variant === 'holiday' ? 'pair' : variant === 'dropper' ? 'dropper' : 'woozy';
  const shot = model === 'pair' ? 'holiday-pair' : `${holiday ? 'holiday' : 'main'}-${model}`;
  return { holiday, model, shot, label: holiday ? 'holiday' : 'main' };
}
let bottle = null; // the 3D bottle, once it has loaded
function dress(b, look) {
  b.setLabel(look.label);
  b.setSticker(look.holiday ? 'holiday' : 'batch');
  b.setModel(look.model);
  b.setHat(look.holiday);
}
function showShot(variant) {
  const look = lookFor(variant);
  const id = look.shot;
  if (bottle) {
    dress(bottle, look);
    bottle.nudge(5);
  }
  $$('[data-shot]').forEach((el) => {
    const on = el.dataset.shot === id;
    if (on) el.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; });
    el.classList.toggle('is-on', on);
  });
}
function bumpShot() {
  bottle?.nudge(9);
  const el = $('[data-shot].is-on');
  if (!el) return;
  el.classList.remove('is-bump'); void el.offsetWidth; el.classList.add('is-bump');
}
function tiltBottle() {
  // the bottle leans toward the pointer, like turning it in your hand
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stage = $('[data-stage]');
  stage.addEventListener('pointermove', (e) => {
    if (isStill()) return;
    const r = stage.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    stage.style.setProperty('--ry', `${(x * 16).toFixed(2)}deg`);
    stage.style.setProperty('--rx', `${(-y * 6).toFixed(2)}deg`);
  });
  stage.addEventListener('pointerleave', () => { stage.style.removeProperty('--ry'); stage.style.removeProperty('--rx'); });
}

// "Reduce motion": the still photo instead of the 3D bottle, no falling speckles
function isStill() { return document.documentElement.classList.contains('still'); }
function setStill(on) {
  document.documentElement.classList.toggle('still', on);
  try { localStorage.setItem('dirks-motion', on ? 'reduced' : 'full'); } catch { /* private mode */ }
  $$('[data-motion-toggle]').forEach((b) => b.setAttribute('aria-pressed', String(on)));
  snow.toggle(state.holiday);
  if (on) bottle?.pause(true);
  else if (bottle) bottle.pause(false);
  else boot3D();
}

// the real 3D bottle takes over from the photo once it's ready; the photo stays if WebGL can't run
let booting = false;
async function boot3D() {
  if (bottle || booting || isStill()) return;
  booting = true;
  const host = $('[data-bottle]');
  try {
    const probe = document.createElement('canvas');
    if (!probe.getContext('webgl2') && !probe.getContext('webgl')) throw new Error('no webgl');
    const { createBottle } = await import('./bottle.js');
    const look = lookFor(state.variant);
    const b = await createBottle(host, {
      labels: {
        main: 'assets/img/label-main.webp', holiday: 'assets/img/label-holiday.webp',
        mainSmall: 'assets/img/label-small-main.webp', holidaySmall: 'assets/img/label-small-holiday.webp',
      },
      label: look.label,
    });
    dress(b, lookFor(state.variant));
    bottle = b;
    if (isStill()) b.pause(true);
    host.bottle = b; // handy for poking at it from the console
    requestAnimationFrame(() => host.classList.add('is-3d'));
  } catch (err) {
    console.warn('3D bottle unavailable, showing the photo instead.', err);
  } finally {
    booting = false;
  }
}

// ---------- wire up ----------
function init() {
  renderVariants();
  renderAddPrice();
  handlePaid();
  renderBag();
  renderTicker();
  setHoliday(state.holiday, { pickVariant: false });

  $$('[data-qty]').forEach((b) => b.addEventListener('click', () => {
    state.qty = Math.max(1, Math.min(24, state.qty + +b.dataset.qty));
    renderAddPrice();
  }));
  $('[data-add]').addEventListener('click', addToBag);
  $('[data-email-order]').addEventListener('click', squareCheckout);
  setupCheckout();
  $$('[data-who]').forEach((i) => i.addEventListener('input', () => renderBag()));
  $$('[data-order-email]').forEach((a) => { a.href = `mailto:${STORE.orderEmail}`; a.textContent = STORE.orderEmail; });
  $$('[data-vote]').forEach((a) => { a.href = mailto(`Vote: Dirk's ${a.dataset.vote} design`); });
  $('[data-theme-toggle]').addEventListener('click', () => setHoliday(!state.holiday));
  $$('[data-motion-toggle]').forEach((b) => {
    b.setAttribute('aria-pressed', String(isStill()));
    b.addEventListener('click', () => setStill(!isStill()));
  });
  $('[data-scroll-bag]').addEventListener('click', () => $('#bag').scrollIntoView({ behavior: 'smooth', block: 'center' }));
  $$('[data-pick-holiday]').forEach((a) => a.addEventListener('click', () => {
    if (!state.holiday) setHoliday(true); else selectVariant(defaultPick(true));
  }));
  $('[data-year]').textContent = new Date().getFullYear();

  reveals();
  paintDomStickers();
  showShot(state.variant);
  tiltBottle();
  boot3D();
}

init();
