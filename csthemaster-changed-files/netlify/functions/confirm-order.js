// Called from the thank-you page. Checks the payment with Stripe, counts the stock down once
// (when stock counting is on) and returns the order total for Google Ads purchase tracking.
const { load, apply, tracking } = require('../../lib/stock.js');
const products = require('./products.json');
const json = (status, body) => ({ statusCode: status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });

exports.handler = async (event) => {
  const id = (event.queryStringParameters || {}).session_id || '';
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return json(400, { ok: false });
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return json(200, { ok: true, paid: false });
  try {
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + id + '?expand[]=line_items', { headers: { Authorization: 'Bearer ' + key } });
    const s = await r.json();
    if (!r.ok) return json(404, { ok: false });
    const paid = s.payment_status === 'paid' || s.payment_status === 'no_payment_required';
    let counted = false;
    if (paid && tracking()) {
      try { const { store, st } = await load(event); if (apply(st, s)) await store.setJSON('state', st); counted = true; } catch (e) { console.error('stock', e); }
    }
    const items = ((s.line_items && s.line_items.data) || []).map(li => {
      const name = String(li.description || '').replace(/^PRE-ORDER: /, '');
      const p = products.find(x => x.title === name);
      const qty = li.quantity || 1;
      return { item_id: p ? p.id : name.slice(0, 50), item_name: name, price: Math.round((li.amount_total || 0) / qty) / 100, quantity: qty };
    });
    return json(200, {
      ok: true, paid, counted,
      session_id: s.id,
      value: (s.amount_total || 0) / 100,
      currency: String(s.currency || 'gbp').toUpperCase(),
      items,
    });
  } catch (e) {
    console.error(e);
    return json(500, { ok: false });
  }
};
