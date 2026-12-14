// On-site checkout with Stripe: an Express Checkout button in the order box (Apple Pay,
// Google Pay, Link) and the branded checkout panel with Stripe's Payment Element for cards.
// Card details live in Stripe's own secure iframes; /api/stripe/intent prices the order on
// the server and returns a PaymentIntent for the page to confirm. Same interface as pay.js.
import { STORE, shippingFor } from './catalog.js';

const $ = (s, el = document) => el.querySelector(s);
const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: STORE.currency }).format(n);
const cents = (n) => Math.round(n * 100);

function loadStripe() {
  if (window.Stripe) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://js.stripe.com/v3/'; // Stripe requires loading it from here
    s.onload = resolve; s.onerror = reject;
    document.head.append(s);
  });
}

// app: { bag(), holiday(), ref(), lines(), paid(), fallback() }
export async function initStripe(config, app) {
  if (!config.publishableKey) return null;
  try { await loadStripe(); } catch { return null; }
  const stripe = window.Stripe(config.publishableKey);
  const dialog = $('[data-pay]');
  const root = document.documentElement;

  const totals = () => {
    const subtotal = app.bag().reduce((s, l) => s + STORE.variants[l.variant].price * l.qty, 0);
    const shipping = shippingFor(app.bag().map((l) => l.variant), subtotal);
    return { subtotal, shipping, total: subtotal + shipping };
  };
  const cs = getComputedStyle(root);
  const css = (v, d) => cs.getPropertyValue(v).trim() || d;
  const appearance = () => ({
    theme: 'flat',
    variables: {
      colorPrimary: css('--green', '#ff6a00'),
      colorBackground: '#fffaf0',
      colorText: css('--deep', '#4a2a18'),
      colorDanger: '#b42318',
      fontFamily: '"DM Mono", ui-monospace, Menlo, monospace',
      borderRadius: '12px',
      spacingUnit: '4px',
    },
    rules: {
      '.Input': { border: `2px solid ${css('--deep', '#4a2a18')}`, boxShadow: 'none' },
      '.Input:focus': { border: `2px solid ${css('--green', '#ff6a00')}`, boxShadow: 'none' },
      '.Label': { textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '11px', color: css('--cranberry', '#b34600') },
      '.Tab': { border: `2px solid ${css('--deep', '#4a2a18')}` },
      '.Tab--selected': { borderColor: css('--green', '#ff6a00') },
    },
  });
  const elements = stripe.elements({
    mode: 'payment',
    amount: Math.max(50, cents(totals().total)),
    currency: STORE.currency.toLowerCase(),
    appearance: appearance(),
    fonts: [{ family: 'DM Mono', src: `url(${location.origin}/assets/fonts/dm-mono-latin-400-normal.woff2)`, weight: '400' }],
  });

  const status = (msg, bad = false) => {
    const el = $('[data-pay-status]');
    el.textContent = msg; el.hidden = !msg; el.classList.toggle('is-bad', bad);
  };
  const busy = (on) => dialog.classList.toggle('is-busy', on);

  // server prices the order and makes the PaymentIntent
  async function intent(shipping) {
    const res = await fetch('/api/stripe/intent', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ref: app.ref(), holiday: app.holiday(), items: app.bag().map((l) => ({ variant: l.variant, qty: l.qty })), shipping }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.clientSecret) throw new Error(data.error || 'Checkout is having a moment. Please try again.');
    return data.clientSecret;
  }
  async function confirm(clientSecret, ship) {
    const { error, paymentIntent } = await stripe.confirmPayment({
      elements, clientSecret, redirect: 'if_required',
      confirmParams: {
        return_url: `${location.origin}/?paid=1`,
        payment_method_data: { billing_details: { name: ship.name, email: ship.email } },
      },
    });
    if (error) throw new Error(error.message || 'Payment didn’t go through.');
    fetch('/api/stripe/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: paymentIntent.id, ref: app.ref() }) }).catch(() => {});
    return paymentIntent;
  }
  function done() {
    if (!dialog.open) dialog.showModal();
    dialog.classList.add('is-done');
    $('[data-pay-receipt]').hidden = true;
    app.paid();
  }

  // ---- Express Checkout (Apple Pay / Google Pay / Link) in the order box
  const express = elements.create('expressCheckout', {
    buttonType: { applePay: 'buy', googlePay: 'buy' },
    buttonTheme: { applePay: 'black', googlePay: 'black' },
    buttonHeight: 52,
    layout: { maxColumns: 1, maxRows: 3, overflow: 'never' },
  });
  express.on('ready', ({ availablePaymentMethods }) => {
    root.classList.toggle('has-express', !!availablePaymentMethods && Object.values(availablePaymentMethods).some(Boolean));
  });
  express.on('click', (event) => {
    const t = totals();
    event.resolve({
      emailRequired: true,
      phoneNumberRequired: false,
      shippingAddressRequired: true,
      allowedShippingCountries: ['US'],
      lineItems: [
        ...app.lines().map((l) => ({ name: `${l.qty} × ${l.name}`, amount: cents(l.total) })),
      ],
      shippingRates: [{ id: 'usps', displayName: t.shipping ? 'USPS shipping' : 'Free shipping', amount: cents(t.shipping) }],
    });
  });
  express.on('confirm', async (event) => {
    status('');
    try {
      const { error } = await elements.submit();
      if (error) throw new Error(error.message);
      const a = event.shippingAddress?.address || {};
      const ship = {
        name: event.shippingAddress?.name || event.billingDetails?.name || '',
        email: event.billingDetails?.email || '', phone: event.billingDetails?.phone || '',
        address1: a.line1 || '', address2: a.line2 || '', city: a.city || '', state: a.state || '', zip: a.postal_code || '', country: a.country || 'US',
      };
      await confirm(await intent(ship), ship);
      done();
    } catch (err) {
      event.paymentFailed?.({ reason: 'fail' });
      if (!dialog.open) dialog.showModal();
      status(err.message, true);
    }
  });
  express.mount('[data-stripe-express]');

  // ---- checkout panel: email first (Link), then shipping + payment
  dialog.classList.add('pay--stripe');
  $('[data-pay-manual]').disabled = true; // the Square-only fields: off, so they don't block submit
  const linkAuth = elements.create('linkAuthentication');
  const address = elements.create('address', {
    mode: 'shipping',
    allowedCountries: ['US'],
    fields: { phone: 'never' },
  });
  const payment = elements.create('payment', {
    layout: { type: 'tabs' },
    wallets: { applePay: 'never', googlePay: 'never' }, // those live in the express button
    fields: { billingDetails: { email: 'never', name: 'never' } },
  });
  let email = '';
  let emailComplete = false;
  const step = (name) => { dialog.dataset.step = name; };
  // Link fills in the address (and card) of a shopper who verifies their email; that only
  // works if the Address Element is already mounted, so it is, just tucked away until then.
  address.on('change', (e) => {
    if (e.complete && dialog.dataset.step === 'email' && emailComplete) step('details');
  });
  linkAuth.on('change', (e) => {
    email = e.value?.email || '';
    emailComplete = !!e.complete;
  });
  $('[data-pay-next]').addEventListener('click', () => {
    if (!emailComplete) { status('Please enter your email.', true); return; }
    status('');
    step('details');
  });

  function renderSummary() {
    const t = totals();
    $('[data-pay-lines]').innerHTML = app.lines().map((l) =>
      `<li><span>${l.qty} × ${l.name}</span><span>${money(l.total)}</span></li>`).join('');
    $('[data-pay-ship]').textContent = t.shipping ? money(t.shipping) : 'Free';
    $('[data-pay-total]').textContent = money(t.total);
    $('[data-pay-btn]').textContent = `Pay ${money(t.total)}`;
  }
  let linkMounted = false;
  function open() {
    if (!app.bag().length) return;
    dialog.classList.remove('is-done');
    status('');
    renderSummary();
    if (!dialog.dataset.step) dialog.dataset.step = 'email';
    dialog.showModal();
    if (!linkMounted) {
      linkAuth.mount('[data-link-auth]');
      address.mount('[data-address]');
      payment.mount('[data-card]');
      linkMounted = true;
    }
  }
  $('[data-pay-close]').addEventListener('click', () => dialog.close());
  $('[data-pay-close-done]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('[data-pay-hosted]').addEventListener('click', (e) => { e.preventDefault(); dialog.close(); app.fallback(); });

  $('[data-pay-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (dialog.dataset.step === 'email') { $('[data-pay-next]').click(); return; }
    status(''); busy(true);
    try {
      const { error } = await elements.submit();
      if (error) throw new Error(error.message);
      const { complete, value } = await address.getValue();
      if (!complete) throw new Error('Please finish your shipping address.');
      const a = value.address || {};
      const ship = {
        name: value.name || '', email, phone: value.phone || '',
        address1: a.line1 || '', address2: a.line2 || '', city: a.city || '', state: a.state || '', zip: a.postal_code || '', country: a.country || 'US',
      };
      await confirm(await intent(ship), ship);
      done();
      dialog.dataset.step = 'email';
    } catch (err) {
      status(err.message, true);
    } finally { busy(false); }
  });

  return {
    open,
    update() {
      if (app.bag().length) elements.update({ amount: Math.max(50, cents(totals().total)), appearance: appearance() });
      if (dialog.open) renderSummary();
    },
  };
}
