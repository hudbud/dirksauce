// On-site checkout with Square's Web Payments SDK: an Apple Pay / Google Pay express button
// in the order box, and a branded checkout panel (shipping + card) so people never leave the
// site. The card fields are Square's own secure iframes; we only ever see a one-time token,
// which /api/pay turns into a Square order + payment. If anything here can't load, the
// order button keeps using Square's hosted checkout page.
import { STORE } from './catalog.js';

const $ = (s, el = document) => el.querySelector(s);
const amount = (n) => n.toFixed(2);
const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: STORE.currency }).format(n);

export function shippingFor(subtotal) {
  const s = STORE.shipping || {};
  return s.freeOver && subtotal >= s.freeOver ? 0 : (s.flat || 0);
}

function loadSdk(env) {
  if (window.Square) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = env === 'sandbox' ? 'https://sandbox.web.squarecdn.com/v1/square.js' : 'https://web.squarecdn.com/v1/square.js';
    s.onload = resolve; s.onerror = reject;
    document.head.append(s);
  });
}

// app: { bag(), holiday(), ref(), lines(), paid(), fallback() }
export async function initPay(config, app) {
  if (!config.appId || !config.locationId) return null;
  try { await loadSdk(config.env); } catch { return null; }
  let payments;
  try { payments = window.Square.payments(config.appId, config.locationId); } catch { return null; }

  const dialog = $('[data-pay]');
  const totals = () => {
    const subtotal = app.bag().reduce((s, l) => s + STORE.variants[l.variant].price * l.qty, 0);
    const shipping = shippingFor(subtotal);
    return { subtotal, shipping, total: subtotal + shipping };
  };
  const requestFor = () => {
    const t = totals();
    return {
      countryCode: 'US', currencyCode: STORE.currency,
      total: { amount: amount(t.total), label: 'Dirk’s Hot Sauce' },
      lineItems: [
        ...app.lines().map((l) => ({ label: `${l.qty} × ${l.name}`, amount: amount(l.total) })),
        { label: 'Shipping', amount: amount(t.shipping) },
      ],
      requestShippingContact: true,
      requestBillingContact: false,
      shippingOptions: [{ id: 'standard', label: t.shipping ? 'USPS shipping' : 'Free shipping', amount: amount(t.shipping) }],
    };
  };
  const paymentRequest = payments.paymentRequest(requestFor());

  // ---- wallets (Apple Pay shows only on Apple devices with a card set up; Google Pay elsewhere)
  let applePay = null; let googlePay = null;
  try { applePay = await payments.applePay(paymentRequest); } catch { /* not available here */ }
  if (!applePay) {
    try {
      googlePay = await payments.googlePay(paymentRequest);
      await googlePay.attach('[data-gpay-express]', { buttonColor: 'black', buttonSizeMode: 'fill', buttonType: 'buy' });
    } catch { googlePay = null; }
  }
  document.documentElement.classList.toggle('has-applepay', !!applePay);
  document.documentElement.classList.toggle('has-gpay', !!googlePay);

  // ---- card form, styled to match the site
  let card = null;
  const cs = getComputedStyle(document.documentElement);
  const ink = cs.getPropertyValue('--deep').trim() || '#4a2a18';
  const accent = cs.getPropertyValue('--orange').trim() || '#ff6a00';
  async function ensureCard() {
    if (card) return card;
    card = await payments.card({
      style: {
        '.input-container': { borderColor: ink, borderWidth: '2px', borderRadius: '12px' },
        '.input-container.is-focus': { borderColor: accent },
        '.input-container.is-error': { borderColor: '#c0262d' },
        input: { color: ink, fontSize: '16px', backgroundColor: '#fffaf0' },
        'input::placeholder': { color: '#9a7d68' },
        '.message-text': { color: ink },
        '.message-icon': { color: ink },
      },
    });
    await card.attach('[data-card]');
    return card;
  }

  const status = (msg, bad = false) => {
    const el = $('[data-pay-status]');
    el.textContent = msg; el.hidden = !msg; el.classList.toggle('is-bad', bad);
  };
  const busy = (on) => dialog.classList.toggle('is-busy', on);

  async function charge(body) {
    const res = await fetch('/api/pay', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ref: app.ref(), holiday: app.holiday(), items: app.bag().map((l) => ({ variant: l.variant, qty: l.qty })), ...body }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'Payment didn’t go through. Please try again.');
    return data;
  }

  function done(data) {
    if (!dialog.open) dialog.showModal();
    dialog.classList.add('is-done');
    $('[data-pay-receipt]').href = data.receipt || '#';
    $('[data-pay-receipt]').hidden = !data.receipt;
    app.paid();
  }

  // wallet sheet: Apple/Google collect shipping address + email themselves
  async function wallet(method) {
    if (!app.bag().length) return;
    paymentRequest.update(requestFor());
    status('');
    try {
      const result = await method.tokenize();
      if (result.status !== 'OK') return; // closed the sheet
      busy(true);
      const c = result.details?.shipping?.contact || {};
      const data = await charge({ sourceId: result.token, shipping: fromContact(c) });
      done(data);
    } catch (err) {
      if (!dialog.open) dialog.showModal();
      status(err.message, true);
    } finally { busy(false); }
  }
  const onWallet = (e) => { e.preventDefault(); wallet(applePay || googlePay); };
  document.querySelectorAll('[data-applepay]').forEach((b) => b.addEventListener('click', onWallet));
  if (googlePay) {
    // Google's button is its own element; listen on its container
    $('[data-gpay-express]').addEventListener('click', onWallet);
  }

  // ---- panel
  function renderSummary() {
    const t = totals();
    $('[data-pay-lines]').innerHTML = app.lines().map((l) =>
      `<li><span>${l.qty} × ${l.name}</span><span>${money(l.total)}</span></li>`).join('');
    $('[data-pay-ship]').textContent = t.shipping ? money(t.shipping) : 'Free';
    $('[data-pay-total]').textContent = money(t.total);
    $('[data-pay-btn]').textContent = `Pay ${money(t.total)}`;
  }
  async function open() {
    if (!app.bag().length) return;
    dialog.classList.remove('is-done');
    status('');
    renderSummary();
    dialog.showModal();
    try { await ensureCard(); } catch { status('Card payments couldn’t load. Use the Square checkout link below.', true); }
  }
  $('[data-pay-close]').addEventListener('click', () => dialog.close());
  $('[data-pay-close-done]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('[data-pay-hosted]').addEventListener('click', (e) => { e.preventDefault(); dialog.close(); app.fallback(); });

  $('[data-pay-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ship = {
      name: f.get('name'), email: f.get('email'), phone: f.get('phone'),
      address1: f.get('address1'), address2: f.get('address2'),
      city: f.get('city'), state: f.get('state'), zip: f.get('zip'), country: 'US',
    };
    status(''); busy(true);
    try {
      const c = await ensureCard();
      const [givenName, ...rest] = String(ship.name).trim().split(/\s+/);
      const result = await c.tokenize({
        amount: amount(totals().total), currencyCode: STORE.currency, intent: 'CHARGE',
        customerInitiated: true, sellerKeyedIn: false,
        billingContact: { givenName, familyName: rest.join(' '), email: ship.email, addressLines: [ship.address1, ship.address2].filter(Boolean), city: ship.city, state: ship.state, postalCode: ship.zip, countryCode: 'US' },
      });
      if (result.status !== 'OK') throw new Error(result.errors?.[0]?.message || 'Check your card details.');
      done(await charge({ sourceId: result.token, verificationToken: result.verificationToken, shipping: ship }));
    } catch (err) {
      status(err.message, true);
    } finally { busy(false); }
  });

  return { open, update: () => { if (app.bag().length) paymentRequest.update(requestFor()); if (dialog.open) renderSummary(); } };
}

function fromContact(c) {
  const lines = c.addressLines || [];
  return {
    name: [c.givenName, c.familyName].filter(Boolean).join(' '),
    email: c.email || '', phone: c.phone || '',
    address1: lines[0] || '', address2: lines.slice(1).join(', '),
    city: c.city || '', state: c.state || '', zip: c.postalCode || '', country: c.countryCode || 'US',
  };
}
