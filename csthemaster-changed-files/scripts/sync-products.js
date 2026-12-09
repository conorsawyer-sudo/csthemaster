// Runs on every Netlify deploy (see netlify.toml).
// Source of truth: data/products.json (edited through int-tcg.com/admin).
// 1) writes the product list into index.html (var P, var IMG, var SLUG)
// 2) writes netlify/functions/products.json so checkout charges the same prices
// 3) builds one page per product at /products/<name> (for Google Ads and search)
// 4) rebuilds sitemap.xml and a Google Merchant Center feed at /feed.xml
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const SITE = 'https://int-tcg.com';
const CATS = ['s', 'p', 'c', 'g', 'b', 'm', 'a'];
const CAT_NAME = { s: 'Sealed box', p: 'Booster pack', c: 'Single card', g: 'Graded card', b: 'Bundle', m: 'Mystery pack', a: 'Accessory' };
const CAT_PLURAL = { s: 'Sealed boxes & ETBs', p: 'Booster packs', c: 'Singles', g: 'Graded cards', b: 'Bundles & tins', m: 'Mystery packs', a: 'Accessories' };
const SHIP = process.env.SHIPPING_GBP !== undefined ? Number(process.env.SHIPPING_GBP) : 3.99;

const data = JSON.parse(fs.readFileSync(path.join(root, 'data', 'products.json'), 'utf8'));
// Stock counting: switched on/off in /admin (Shop > Settings). Off = stock numbers are ignored.
let settings = {};
try { settings = JSON.parse(fs.readFileSync(path.join(root, 'data', 'settings.json'), 'utf8')); } catch (e) {}
// Shop-wide details, edited in one place (data/settings.json, or /admin > Shop > Settings)
const EMAIL = String(settings.contact_email || 'int.tcg@gmail.com').trim();
const COMPANY = {
  name: String(settings.company_name || 'INTERNATIONAL TCG LTD').trim(),
  number: String(settings.company_number || '16961031').trim(),
  office: String(settings.registered_office || '65 Arcon Road, Ashford, Kent TN23 5BZ').trim(),
};
const COMPANY_LINE = `${COMPANY.name} · Company no. ${COMPANY.number} · Registered office: ${COMPANY.office}`;
const REVIEWS = String(settings.reviews_provider || '').trim(); // '' = reviews hidden
// Free UK delivery at or above this basket total (£). Set in data/settings.json: free_delivery_over. 0 = never free.
const FREE = settings.free_delivery_over !== undefined && settings.free_delivery_over !== '' && !isNaN(Number(settings.free_delivery_over)) ? Math.max(0, Number(settings.free_delivery_over)) : 99;
// stock is counted per product: switch 'Count stock' on for that product in /admin
const list = (data.products || []).filter(p => p && p.title);
list.forEach((p) => {
  if (!(Number(p.price) > 0)) throw new Error('Product "' + p.title + '" needs a price above 0');
  if (CATS.indexOf(p.category) < 0) throw new Error('Product "' + p.title + '" has an unknown category: ' + p.category);
});

// sourced-to-order lines: 3-5 working days to process, delivered within 7 days of purchase
const SLOW = list.map(p => p.dispatch === 'sourced');
// counted stock: a whole number when counting is on and the product has a count, otherwise null
const COUNT = list.map(p => p.track_stock === true && p.stock !== undefined && p.stock !== null && p.stock !== '' && !isNaN(Number(p.stock)) ? Math.max(0, Math.floor(Number(p.stock))) : null);
const P = list.map((p, i) => [String(p.title).trim(), Math.round(Number(p.price) * 100) / 100, p.in_stock === false || COUNT[i] === 0 ? 0 : 1, p.category, p.japanese ? 1 : 0, p.preorder ? 1 : 0, COUNT[i] === null ? 20 : Math.min(20, COUNT[i])]);
const IMG = {};
list.forEach((p, i) => { if (p.image) IMG[i] = String(p.image).replace(/^\//, ''); });
// extra photos per product (shown as thumbnails on the product page)
const PHOTOS = list.map(p => (Array.isArray(p.photos) ? p.photos : []).map(x => String(x && x.photo || x || '').replace(/^\//, '')).filter(Boolean));
const HOV = {};
list.forEach((p, i) => { if (p.hover_image) HOV[i] = String(p.hover_image).replace(/^\//, ''); });

// URL names: lower case, accents removed, words joined by dashes. Stays the same as long as the title does.
function slugify(t) {
  return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90).replace(/-+$/, '') || 'product';
}
const used = {};
const SLUG = P.map(p => { let s = slugify(p[0]), n = s, k = 2; while (used[n]) n = s + '-' + k++; used[n] = 1; return n; });

// Category landing pages: one real page per category, built from products.json, for Google Ads and search.
// test(i) decides which products appear. A product can be on more than one page.
const isTitle = (i, re) => re.test(P[i][0]);
const CAT_PAGES = [
  { slug: 'japanese-booster-boxes', menu: 'Japanese booster boxes', h1: 'Japanese Pokémon booster boxes',
    title: 'Japanese Pokémon Booster Boxes UK | Sealed | International TCG',
    desc: 'Factory-sealed Japanese Pokémon TCG booster boxes, sent tracked across the UK. Current and upcoming Japanese sets, with pre-orders open.',
    intro: 'Factory-sealed Japanese Pokémon TCG booster boxes, sent tracked across the UK. Japanese sets share the artwork of their English counterparts, with Japanese text and a print quality collectors prize. Upcoming boxes can be pre-ordered to lock in your price.',
    test: i => !!P[i][4] && P[i][3] === 's' && isTitle(i, /booster box/i) && !isTitle(i, /Pok.mon Center|Special Box/i) },
  { slug: 'elite-trainer-boxes', menu: 'Elite Trainer Boxes', h1: 'Pokémon Elite Trainer Boxes',
    title: 'Pokémon Elite Trainer Boxes (ETB) UK | International TCG',
    desc: 'Sealed Pokémon TCG Elite Trainer Boxes, including Pokémon Center exclusive ETBs. Booster packs, sleeves, dice and a storage box. Tracked UK delivery.',
    intro: 'Sealed Pokémon TCG Elite Trainer Boxes, including Pokémon Center exclusive editions. An ETB is the classic way to open a new set: booster packs plus card sleeves, energy cards, dice and a sturdy storage box. Every ETB is factory sealed and sent tracked across the UK.',
    test: i => P[i][3] === 's' && isTitle(i, /\bETBs?\b|Elite Trainer Box/i) },
  { slug: 'booster-packs', menu: 'Booster packs', h1: 'Pokémon booster packs',
    title: 'Pokémon Booster Packs UK | Sealed & Unweighed | International TCG',
    desc: 'Single sealed Pokémon TCG booster packs from current sets. Unweighed packs from UK distributors, sent tracked across the UK.',
    intro: 'Single sealed Pokémon TCG booster packs from current sets. Our packs come from UK distributors and are never weighed or searched. The quickest way to chase a hit without buying a full box.',
    test: i => P[i][3] === 'p' },
  { slug: 'pokemon-center-exclusives', menu: 'Pokémon Center exclusives', h1: 'Pokémon Center exclusives',
    title: 'Pokémon Center Exclusives UK | ETBs & Special Boxes | International TCG',
    desc: 'Genuine Pokémon Center exclusive sealed product: Pokémon Center ETBs and Japanese Pokémon Center special boxes. Tracked UK delivery.',
    intro: 'Pokémon Center exclusive sealed product, from Pokémon Center Elite Trainer Boxes to Japanese Pokémon Center special boxes. These are sold through official Pokémon Center stores, so they are harder to find in the UK. Every item is genuine and factory sealed.',
    test: i => isTitle(i, /Pok.mon Center/i) },
  { slug: 'bundles-and-tins', menu: 'Bundles & tins', h1: 'Pokémon bundles, tins & starter sets',
    title: 'Pokémon Booster Bundles, Tins & Starter Sets UK | International TCG',
    desc: 'Pokémon TCG booster bundles, card bundles, tins, starter sets and decks in English and Japanese. Tracked UK delivery.',
    intro: 'Pokémon TCG booster bundles, card bundles, tins, starter sets and decks, in English and Japanese. Bundles are a good-value way to open several packs at once, and starter sets come ready to play. Everything is sent tracked across the UK.',
    test: i => P[i][3] === 'b' || (P[i][3] === 's' && isTitle(i, /\b(bundle|tin)\b/i)) },
  { slug: 'mystery-packs', menu: 'Mystery packs', h1: 'Pokémon mystery packs',
    title: 'Pokémon Mystery Packs UK | Guaranteed Holos | International TCG',
    desc: 'Hand-sorted Pokémon card mystery packs with guaranteed holos, packed by us in Kent. A fun gift or an easy way to grow a collection.',
    intro: 'Hand-sorted Pokémon card mystery packs, packed by us in Kent. Each listing says exactly what is inside, from guaranteed holos to no duplicates. A fun gift, or an easy way to grow a collection.',
    test: i => P[i][3] === 'm' },
  { slug: 'singles', menu: 'Singles', h1: 'Pokémon single cards',
    title: 'Pokémon Single Cards UK | Near Mint English & Japanese | International TCG',
    desc: 'Near mint English and Japanese Pokémon TCG singles: holo rares, reverse holos, Double Rare ex cards and graded slabs. Sleeved and toploaded.',
    intro: 'Near mint English and Japanese Pokémon TCG singles, from holo rares and reverse holos to Double Rare ex cards, plus graded slabs. Every card is checked by hand, then sleeved and toploaded for posting.',
    test: i => P[i][3] === 'c' || P[i][3] === 'g' },
  { slug: 'pre-orders', menu: 'Pre-orders', h1: 'Pokémon TCG pre-orders',
    title: 'Pokémon TCG Pre-orders UK | Booster Boxes & ETBs | International TCG',
    desc: 'Pre-order upcoming Pokémon TCG booster boxes and ETBs. Your price is locked when you order and it ships as soon as stock reaches us.',
    intro: 'Pre-order upcoming Pokémon sealed product to secure stock before release. Your price is locked when you order, and your order ships as soon as stock reaches us. Release dates come from the publisher and may change.',
    test: i => !!P[i][5] },
];
// the page a product "belongs" to, for breadcrumbs and "Shop all" links
const CRUMB_ORDER = ['japanese-booster-boxes', 'elite-trainer-boxes', 'booster-packs', 'pokemon-center-exclusives', 'bundles-and-tins', 'mystery-packs', 'singles', 'pre-orders'];
const CAT_BY_SLUG = {}; CAT_PAGES.forEach(c => { CAT_BY_SLUG[c.slug] = c; });
function homeCat(i) { for (const s of CRUMB_ORDER) if (CAT_BY_SLUG[s].test(i)) return CAT_BY_SLUG[s]; return null; }

const CAT_MENU_HTML = CAT_PAGES.map(c => `<a href="/${c.slug}">${c.menu.replace(/&/g, '&amp;')}</a>`).join('');

// ---- 1) index.html ----
const file = path.join(root, 'index.html');
let html = fs.readFileSync(file, 'utf8');
const pRe = /var P = \[[\s\S]*?\n\s*\];/;
const iRe = /var IMG = \{[\s\S]*?\};/;
const sRe = /var SLUG = \[[^\]]*\];/;
if (!pRe.test(html) || !iRe.test(html) || !sRe.test(html)) throw new Error('Could not find the product list in index.html');
html = html.replace(pRe, () => 'var P = [\n' + P.map(r => '    ' + JSON.stringify(r)).join(',\n') + '\n  ];');
html = html.replace(iRe, () => 'var IMG = ' + JSON.stringify(IMG, null, 4).replace(/\n}/, '\n  }') + ';');
html = html.replace(sRe, () => 'var SLUG = ' + JSON.stringify(SLUG) + ';');
html = html.replace(/var HOV = \{[^;]*\};/, () => 'var HOV = ' + JSON.stringify(HOV) + ';');
// homepage rows: "New in" = products ticked New in (or, if none are ticked, the newest in-stock sealed products);
// "Back in stock" = products ticked Back in stock that are in stock
let NEWIN = P.map((p, i) => i).filter(i => list[i].new_in === true && P[i][2]);
if (!NEWIN.length) NEWIN = P.map((p, i) => i).filter(i => P[i][2] && !P[i][5] && 'cga'.indexOf(P[i][3]) < 0).slice(0, 10);
const BACKIN = P.map((p, i) => i).filter(i => list[i].back_in_stock === true && P[i][2]);
html = html.replace(/var NEWIN = \[[^\]]*\];/, () => 'var NEWIN = ' + JSON.stringify(NEWIN) + ';');
html = html.replace(/var BACKIN = \[[^\]]*\];/, () => 'var BACKIN = ' + JSON.stringify(BACKIN) + ';');
html = html.replace(/<!--CATMENU-->[\s\S]*?<!--\/CATMENU-->/, () => '<!--CATMENU-->' + CAT_MENU_HTML + '<!--/CATMENU-->');
fs.writeFileSync(file, html);

// ---- 2) checkout price list ----
const out = P.map((p, i) => ({ i, id: SLUG[i].slice(0, 50), title: p[0], price: p[1], inStock: !!p[2], preorder: !!p[5], image: IMG[i] || null, stock: COUNT[i] }));
fs.writeFileSync(path.join(root, 'netlify', 'functions', 'products.json'), JSON.stringify(out, null, 1));
fs.writeFileSync(path.join(root, 'netlify', 'functions', 'shop-settings.json'), JSON.stringify({ free_delivery_over: FREE, shipping_gbp: SHIP }, null, 1) + '\n');

// ---- 3) product pages ----
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = n => '£' + Number(n).toFixed(2);
const gbp = n => '£' + (Number(n) % 1 ? Number(n).toFixed(2) : String(Number(n)));
const abs = i => IMG[i] ? SITE + '/' + encodeURI(IMG[i]) : SITE + '/og-image.png';
const cdn = (i, w) => '/.netlify/images?url=' + encodeURIComponent('/' + IMG[i]) + '&w=' + w + '&fm=webp';

function lang(p) { return p[4] || /Japanese/i.test(p[0]) ? 'Japanese' : /English/i.test(p[0]) ? 'English' : ''; }
// Singles share one template, built from the title: "Pokémon TCG <Card> <No./Total> <Rarity> – <Language> <Set> – <Condition>"
function cardInfo(i) {
  const p = P[i]; if (p[3] !== 'c') return null;
  const parts = p[0].split(/\s+[–—-]\s+/);
  const m = /^(?:Pok.mon TCG:?\s+)?(.*?)\s+(\d+\/\d+)\s*(.*)$/.exec(parts[0] || '');
  if (!m || parts.length < 2) return null;
  const lm = /^(English|Japanese)\s+(.*)$/.exec(parts[1]) || [null, lang(p), parts[1]];
  let set = lm[2] || '';
  const code = /^(sv\d+[a-z]?|s\d+[a-z]?|m\d+[a-z]?)\s+(.*)$/i.exec(set); if (code) set = `${code[2]} (${code[1]})`;
  return { name: m[1], number: m[2], rarity: m[3] || '', language: lm[1] || '', set, condition: parts[2] || '' };
}
function singleText(i) {
  const c = cardInfo(i); if (!c) return '';
  return `${c.name} ${c.number}${c.rarity ? ` (${c.rarity})` : ''} from the ${c.language ? c.language + ' ' : ''}${c.set} set.${c.condition ? ` Condition: ${c.condition}.` : ''} A genuine Pokémon TCG single, checked by hand, then sleeved and toploaded for posting.`;
}
function describe(i) {
  const src = list[i], p = P[i];
  if (src.description && String(src.description).trim()) return String(src.description).trim();
  if (singleText(i)) return singleText(i) + (p[5] ? ' Pre-order: we ship as soon as stock reaches us.' : '');
  const l = lang(p), what = CAT_NAME[p[3]].toLowerCase();
  const bits = [];
  if (p[3] === 'c' || p[3] === 'g') bits.push(`${p[0]}. A genuine${l ? ' ' + l : ''} Pokémon TCG ${what}${/Near Mint/i.test(p[0]) ? ' in near mint condition' : ''}, checked by hand, sleeved and toploaded for posting.`);
  else if (p[3] === 'a') bits.push(`${p[0]}. Keep your Pokémon cards protected.`);
  else bits.push(`${p[0]}. Genuine${l ? ' ' + l : ''} Pokémon TCG product, ${p[3] === 'm' ? 'packed by us' : 'factory sealed'}${SLOW[i] ? '.' : ' and stored in our UK stock.'}`);
  if (p[5]) bits.push('Pre-order: pay now and we ship as soon as stock reaches us.');
  else if (SLOW[i]) bits.push('Allow 3–5 working days for processing, with delivery within 7 days of purchase. Sent tracked across the UK.');
  else bits.push('Order before 2pm for same-day dispatch; orders after 2pm are shipped the next working day. Sent tracked across the UK.');
  bits.push(`UK delivery ${money(SHIP)}${FREE > 0 ? `, free on orders over ${money(FREE)}` : ''}.`);
  return bits.join(' ');
}
function dispatchText(i) {
  const p = P[i];
  if (p[5]) return 'Ships as soon as stock arrives';
  return SLOW[i] ? 'Processed in 3–5 working days, delivered within 7 days of purchase' : 'Order before 2pm for same-day dispatch. Orders placed after 2pm are shipped the next working day.';
}
function stockLine(i) {
  const p = P[i];
  if (!p[2]) return '<b>Sold out</b>';
  if (p[5]) return '<b>Pre-order</b> · ships as soon as stock arrives';
  const few = COUNT[i] !== null && COUNT[i] <= 5 ? ` · only ${COUNT[i]} left` : '';
  return (SLOW[i] ? '<b>In stock</b> · delivered within 7 days' : '<b>In stock</b> · order before 2pm for same-day dispatch') + few;
}
function specs(i) {
  const p = P[i], src = list[i], rows = [];
  const l = lang(p); if (l) rows.push(['Language', l]);
  rows.push(['Product', CAT_NAME[p[3]]]);
  const card = cardInfo(i);
  if (card) { rows.push(['Set', card.set]); rows.push(['Card number', card.number]); if (card.rarity) rows.push(['Rarity', card.rarity]); }
  if (src.contents) rows.push(['Contents', String(src.contents)]);
  rows.push(['Condition', p[3] === 'c' ? (/Near Mint/i.test(p[0]) ? 'Near mint' : 'As pictured') : p[3] === 'g' ? 'Graded' : p[3] === 'm' ? 'Sealed by us' : p[3] === 'a' ? 'New' : 'Factory sealed']);
  rows.push(['Dispatch', dispatchText(i)]);
  rows.push(['UK delivery', `${gbp(SHIP)} tracked, ${FREE > 0 ? `free on orders over ${gbp(FREE)}` : 'UK only'}`]);
  return rows.map(r => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('');
}
function tags(p) {
  const t = [];
  if (p[5]) t.push('Pre-order');
  if (!p[2]) t.push('Sold out');
  return t.map(x => `<span class="tag">${esc(x)}</span>`).join('');
}
// set names, so "You might also like" can show the same set first
const SETS = ['30th Celebration|30th Anniversary', 'Ascended Heroes|Mega Dream', 'Pitch Black|Abyss Eye', 'Chaos Rising|Ninja Spinner', 'Perfect Order', 'Storm Emerald', 'Phantasmal Flames|Inferno X', 'Mega Symphonia|Mega Evolution Booster', 'Surging Sparks', 'Destined Rival', 'Pok.mon Center .* Special Box', 'Brilliant Stars', '151', 'Shiny Treasure', 'Ruler of the Black Flame', 'Starter Set|Start Deck', 'Mystery Pack', 'EX Cards Bundle'].map(x => new RegExp('\\b(' + x + ')', 'i'));
function setOf(i) { for (let k = 0; k < SETS.length; k++) if (SETS[k].test(P[i][0])) return k; return -1; }
function related(i) {
  const s = setOf(i), hc = homeCat(i), all = P.map((q, k) => k).filter(k => k !== i && P[k][2]), out = [];
  const add = f => all.forEach(k => { if (out.length < 8 && out.indexOf(k) < 0 && f(k)) out.push(k); });
  if (s > -1) add(k => setOf(k) === s);
  if (hc) add(k => hc.test(k));
  add(k => P[k][3] === P[i][3]);
  add(() => true);
  return out.slice(0, 4);
}

const PAGE_CSS = `
.pp, .pp button, .pp input, .nav .back { font-family: var(--body); }
.nav .back { font-size: 14px; font-weight: 500; letter-spacing: 0; text-transform: none; padding: 10px 16px; }
.pp { padding-top: clamp(24px, 4vw, 48px); }
.crumbs { font-size: 13px; color: var(--fg-dim); margin-bottom: 20px; }
.crumbs a { color: var(--fg-dim); text-decoration: none; } .crumbs a:hover { color: var(--fg); text-decoration: underline; }
.pd { display: grid; gap: clamp(28px, 5vw, 64px); grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); align-items: start; }
.pd .ph { background: #fff; border-radius: 10px; aspect-ratio: 1; display: grid; place-items: center; padding: clamp(20px, 4vw, 40px); }
.pd .ph img { width: 100%; height: 100%; object-fit: contain; }
.thumbs { display: flex; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
.thumbs button { width: 72px; height: 72px; padding: 6px; background: #fff; border: 2px solid transparent; border-radius: 8px; cursor: pointer; }
.thumbs button.on { border-color: var(--gold); }
.thumbs img { width: 100%; height: 100%; object-fit: contain; display: block; }
.pd .ph .none { font-size: 18px; color: #8a8478; }
.pd h1 { font: 600 clamp(26px, 3vw, 34px)/1.2 var(--body); letter-spacing: -.01em; margin: 0 0 14px; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 20px; }
.tag { font-size: 12px; font-weight: 500; padding: 5px 10px; border-radius: 999px; background: var(--bg-raise); border: 1px solid var(--line); color: var(--fg-dim); }
.price { font: 600 28px/1 var(--body); color: var(--fg); margin: 0 0 12px; }
.stock { font-size: 15px; color: var(--fg-dim); display: block; }
.stock b { white-space: nowrap; }
.stock::before { content: ""; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #c45c5c; margin-right: 10px; transform: translateY(-1px); }
.stock.in::before { background: #5fbf74; }
.stock b { color: var(--fg); font-weight: 600; }
.buy { display: flex; flex-wrap: wrap; gap: 10px; margin: 26px 0 6px; }
.qty { display: flex; border: 1px solid var(--line); border-radius: 6px; }
.qty button { background: none; border: 0; color: var(--fg); width: 42px; font-size: 18px; cursor: pointer; }
.qty input { width: 40px; text-align: center; border: 0; padding: 0; background: none; font-size: 16px; font-weight: 500; -moz-appearance: textfield; }
.qty input::-webkit-outer-spin-button, .qty input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.pp .btn { font: 600 15px/1 var(--body); letter-spacing: 0; text-transform: none; padding: 15px 26px; border-radius: 6px; flex: 1 1 140px; text-align: center; text-decoration: none; }
.pp .btn.ghost { background: none; color: var(--fg); border: 1px solid var(--line); }
.pp .btn.ghost:hover { border-color: var(--fg-dim); }
.pp .ok { font-size: 14px; margin: 8px 0 0; } .pp .ok:empty { display: none; }
.specs { margin: 28px 0 0; border-top: 1px solid var(--line); }
.specs div { display: grid; grid-template-columns: 130px 1fr; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--line); font-size: 15px; }
.specs dt { color: var(--fg-dim); } .specs dd { margin: 0; color: var(--fg); }
.pd .desc { margin: 24px 0 0; font-size: 15px; line-height: 1.7; color: #e6e6e6; }
.pd .desc p { margin: 0 0 10px; }
.jpnote { margin: 18px 0 0; padding: 14px 16px; border-left: 3px solid var(--gold); background: var(--bg-raise); border-radius: 0 6px 6px 0; font-size: 14px; line-height: 1.6; }
.jpnote b { display: block; margin-bottom: 4px; } .jpnote p { margin: 0; color: #d6d6d6; }
.relh { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
.relh h2 { margin: 0 !important; }
.relh a { color: #ff6b76; font-weight: 600; font-size: 15px; text-decoration: none; } .relh a:hover { text-decoration: underline; }
.sbar { display: none; }
@media (max-width: 760px) {
  .sbar { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 50; gap: 12px; align-items: center; justify-content: space-between; padding: 10px max(14px, env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); background: rgba(12,12,12,.96); border-top: 1px solid var(--line); backdrop-filter: blur(10px); transform: translateY(110%); transition: transform .25s; }
  .sbar.in { transform: none; }
  .sbar div { min-width: 0; display: grid; } .sbar b { font-size: 18px; } .sbar span { font-size: 12px; color: var(--fg-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sbar .btn { flex: none; padding: 14px 22px; font: 600 15px/1 var(--body); letter-spacing: 0; text-transform: none; border-radius: 6px; color: #fff; }
  body.has-sbar { padding-bottom: 76px; }
  body.has-sbar .toast { bottom: 90px; }
}
.trust { margin: 18px 0 0; font-size: 13px; color: var(--fg-dim); }
.trust a { color: var(--fg-dim); }
.rel { margin-top: clamp(56px, 8vw, 96px); }
.rel h2 { font: 600 22px/1.2 var(--body); border: 0; padding: 0; margin: 0 0 18px; }
.rgrid { display: grid; gap: 16px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.rgrid a { min-width: 0; align-content: start; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; text-decoration: none; color: var(--fg); font-size: 14px; line-height: 1.4; }
.rgrid .ri { display: block; width: 100%; aspect-ratio: 1; background: #fff; border-radius: 8px; padding: 14px; margin-bottom: 6px; transition: transform .2s; }
.rgrid a:hover .ri { transform: translateY(-2px); } .rgrid a:hover span.t { text-decoration: underline; }
.rgrid img { width: 100%; height: 100%; object-fit: contain; display: block; }
.rgrid b { font-weight: 600; }
footer .wrap { font: 400 13px var(--body); letter-spacing: 0; }
/* site header: full menu, search, cart (product + category pages) */
.sitenav .wrap { gap: 18px; }
.sitenav .links { display: flex; gap: 22px; align-items: center; font: 500 13px/1 var(--body); letter-spacing: .08em; text-transform: uppercase; }
.sitenav .links a { color: var(--fg-dim); text-decoration: none; } .sitenav .links a:hover { color: var(--fg); }
.dd { position: relative; }
.dd > a::after { content: " ▾"; font-size: 10px; }
.ddm { display: none; position: absolute; top: 100%; left: -18px; padding: 16px 0 10px; min-width: 250px; background: var(--bg-raise); border: 1px solid var(--line); border-radius: 6px; z-index: 30; flex-direction: column; }
.ddm a { display: block; padding: 10px 18px; text-transform: none; letter-spacing: 0; font-size: 15px; }
.ddm a:hover { background: #1c1c1c; }
.dd:hover .ddm, .dd:focus-within .ddm { display: flex; }
.navr { display: flex; align-items: center; gap: 10px; margin-left: auto; }
.srch { margin: 0; display: block; }
.srch input { width: 210px; padding: 9px 12px; font: 400 14px var(--body); color: var(--fg); background: var(--bg-raise); border: 1px solid var(--line); border-radius: 6px; }
.srch input:focus { border-color: var(--gold); outline: none; }
.sitenav .navtoggle { display: none; width: 40px; height: 40px; background: none; border: 1px solid var(--line); border-radius: 2px; cursor: pointer; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.sitenav .navtoggle span { display: block; width: 18px; height: 1px; background: var(--fg); }
@media (max-width: 1080px) { .srch input { width: 150px; } .sitenav .links { gap: 16px; } }
@media (max-width: 900px) {
  .sitenav .navtoggle { display: flex; }
  .sitenav .links { display: none; position: absolute; top: 100%; left: 0; right: 0; background: var(--bg-raise); border-bottom: 1px solid var(--line); flex-direction: column; align-items: stretch; gap: 0; padding: 6px 0; max-height: calc(100vh - 64px); overflow: auto; }
  .sitenav .links.open { display: flex; }
  .sitenav .links > a, .dd > a { display: block; padding: 14px 20px; border-bottom: 1px solid var(--line); }
  .dd > a::after { content: ""; }
  .ddm { display: flex; position: static; border: 0; border-radius: 0; padding: 0 0 6px; background: none; min-width: 0; }
  .ddm a { padding: 9px 32px; font-size: 14px; }
  .navr .srch { display: none; }
  .sitenav .links .msrch { display: block; padding: 12px 20px; border-bottom: 1px solid var(--line); }
  .sitenav .links .msrch input { width: 100%; }
}
.sitenav .links .msrch { display: none; }
/* footer signup */
.fsign { max-width: 560px; margin-bottom: 26px; }
.fsign h2 { font: italic 800 24px/1.15 var(--display); margin: 0 0 6px; border: 0; padding: 0; }
.fsign p { margin: 0 0 12px; color: var(--fg-dim); font-size: 14px; }
.fsign form { display: flex; gap: 8px; margin: 0; flex-wrap: wrap; }
.fsign input { flex: 1 1 220px; min-width: 0; width: auto; font: 400 16px var(--body); color: var(--fg); background: var(--bg-raise); border: 1px solid var(--line); border-radius: 6px; padding: 12px; }
.fsign input:focus { outline: none; border-color: var(--gold); }
.fsign button { font: 600 15px/1 var(--body); background: var(--gold); color: #fff; border: 0; border-radius: 6px; padding: 13px 20px; cursor: pointer; }
.fsign button:hover { background: #c4141f; }
.fsign .sgout { min-height: 1.3em; margin: 8px 0 0; color: #ff6b76; }
/* why buy from us */
.tstrip { list-style: none; margin: 0 0 clamp(24px, 4vw, 36px); padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); border: 1px solid var(--line); border-radius: 10px; background: var(--bg-raise); }
.tstrip li { padding: 14px 16px; display: grid; gap: 2px; border-left: 1px solid var(--line); font-size: 13px; line-height: 1.35; }
.tstrip li:first-child { border-left: 0; }
.tstrip b { font-size: 14px; color: var(--fg); } .tstrip b::before { content: "✓ "; color: var(--gold); }
.tstrip span { color: var(--fg-dim); }
.tstrip.tsp { grid-template-columns: 1fr 1fr; margin: 22px 0 0; }
.tstrip.tsp li { border-left: 0; border-top: 1px solid var(--line); padding: 10px 14px; }
.tstrip.tsp li:nth-child(-n+2) { border-top: 0; } .tstrip.tsp li:nth-child(even) { border-left: 1px solid var(--line); }
@media (max-width: 900px) { .tstrip:not(.tsp) { grid-template-columns: 1fr 1fr; } .tstrip:not(.tsp) li { border-left: 0; border-top: 1px solid var(--line); } .tstrip:not(.tsp) li:nth-child(-n+2) { border-top: 0; } .tstrip:not(.tsp) li:nth-child(even) { border-left: 1px solid var(--line); } .tstrip:not(.tsp) li:last-child { grid-column: 1 / -1; border-left: 0; } }
.tstrip.tsp li:last-child { grid-column: 1 / -1; border-left: 0; }
/* category landing pages */
.chead { max-width: 760px; margin-bottom: clamp(24px, 4vw, 40px); }
.chead h1 { font: italic 800 clamp(34px, 5vw, 56px)/1.05 var(--display); margin: 0 0 14px; }
.chead .intro { font-size: 17px; line-height: 1.65; color: #e6e6e6; margin: 0 0 10px; }
.chead .count { font-size: 14px; color: var(--fg-dim); margin: 0; }
.tgrid { display: grid; gap: 18px; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
.tile { display: grid; grid-template-rows: auto 1fr; background: var(--bg-raise); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.tile .ti { display: block; aspect-ratio: 1; background: #fff; padding: 16px; }
.tile .ti img { width: 100%; height: 100%; object-fit: contain; display: block; transition: transform .25s; }
.tile .ti:hover img { transform: scale(1.03); }
.tile .none { display: grid; place-items: center; height: 100%; color: #8a8478; }
.tile .tm { display: flex; flex-direction: column; gap: 8px; padding: 14px; }
.tile h2 { font: 500 15px/1.4 var(--body); margin: 0; border: 0; padding: 0; flex: 1; }
.tile h2 a { color: var(--fg); text-decoration: none; } .tile h2 a:hover { text-decoration: underline; }
.tp { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 4px; }
.tp b { font-size: 18px; font-weight: 600; }
.qadd { font: 600 14px/1 var(--body); padding: 11px 14px; border-radius: 6px; border: 0; background: var(--gold); color: #fff; cursor: pointer; text-decoration: none; white-space: nowrap; }
.qadd:hover { background: #c4141f; } .qadd.on { background: #8f0d17; }
.qadd.ghost { background: none; border: 1px solid var(--line); color: var(--fg-dim); }
.bdg { align-self: flex-start; font-size: 12px; font-weight: 600; padding: 4px 9px; border-radius: 999px; border: 1px solid var(--line); color: var(--fg); }
.bdg.in::before { content: "● "; color: #5fbf74; }
.bdg.pre { border-color: var(--gold); color: #ff6b76; }
.bdg.out { color: var(--fg-dim); }
.empty { color: var(--fg-dim); }
.catnav { margin-top: clamp(48px, 7vw, 80px); border-top: 1px solid var(--line); padding-top: 28px; }
.catnav h2 { font: 600 20px/1.2 var(--body); border: 0; padding: 0; margin: 0 0 14px; }
.catnav div { display: flex; flex-wrap: wrap; gap: 8px; }
.catnav a { font-size: 14px; color: var(--fg); text-decoration: none; border: 1px solid var(--line); padding: 9px 14px; border-radius: 999px; }
.catnav a:hover { border-color: var(--gold); }
.toast { position: fixed; left: 50%; bottom: 20px; transform: translate(-50%, 140%); z-index: 60; display: flex; gap: 16px; align-items: center; max-width: calc(100vw - 24px); background: #141414; border: 1px solid var(--gold); border-radius: 8px; padding: 12px 16px; font-size: 14px; color: var(--fg); transition: transform .3s; }
.toast.in { transform: translate(-50%, 0); }
.toast span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 52vw; }
.toast a { color: #ff6b76; font-weight: 600; white-space: nowrap; }
@media (max-width: 560px) { .tgrid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .tile .tm { padding: 10px; } .tp { flex-direction: column; align-items: stretch; } .qadd { text-align: center; } .tile h2 { font-size: 14px; } }
@media (max-width: 760px) { .pd { grid-template-columns: 1fr; } .rgrid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .specs div { grid-template-columns: 110px 1fr; } }
`;

// ---- shared layout for generated pages (category pages and product pages) ----
const GTAG = `<!-- Google tag (Google Ads) -->
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-N7B5T2RL"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
</script>`;
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Saira:ital,wght@0,400;0,500;0,600;0,700;0,800;1,600;1,700;1,800&display=swap">`;
const ICONS = '<link rel="icon" href="/favicon.ico?v=2" sizes="any"><link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">';
const menuLinks = () => CAT_PAGES.map(c => `<a href="/${c.slug}">${esc(c.menu)}</a>`).join('');
function siteHeader() {
  return `<header class="nav sitenav"><div class="wrap">
<a class="logo" href="/" aria-label="INT TCG, home"><img src="/img/logo.svg" alt="INT TCG" width="740" height="450"></a>
<nav class="links" id="links" aria-label="Main">
<div class="dd"><a href="/#shop">Shop</a><div class="ddm">${menuLinks()}</div></div>
<a href="/#collections">Collections</a><a href="/pre-orders">Pre-orders</a><a href="/sell">Sell to us</a><a href="/#about">About</a><a href="/#contact">Contact</a>
<form class="srch msrch" action="/" method="get" role="search"><input name="q" type="search" placeholder="Search products" aria-label="Search products"></form>
</nav>
<div class="navr">
<form class="srch" action="/" method="get" role="search"><input name="q" type="search" placeholder="Search products" aria-label="Search products"></form>
<a class="back" href="/?cart=1#shop" id="cartlink">Cart</a>
<button class="navtoggle" id="navtoggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="links"><span></span><span></span><span></span></button>
</div>
</div></header>`;
}
function siteFooter() {
  return `<footer class="sitefoot"><div class="wrap">
<div class="fsign"><h2>New drops &amp; restocks first</h2><p>Be the first to hear when new sets land and sold-out boxes come back.</p>
<form data-signup novalidate><input type="email" name="email" placeholder="Email address" autocomplete="email" aria-label="Email address" required><button type="submit">Sign up</button></form><p class="sgout" role="status"></p></div>
<nav class="fl" aria-label="Footer"><a href="/#shop">Shop</a>${CAT_PAGES.slice(0, 4).map(c => `<a href="/${c.slug}">${esc(c.menu)}</a>`).join('')}<a href="/sell">Sell to us</a><a href="/delivery-returns">Delivery &amp; Returns</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/#contact">Contact</a><a data-email href="mailto:${esc(EMAIL)}">${esc(EMAIL)}</a></nav>
<p class="co">${esc(COMPANY_LINE)}</p>
</div></footer>`;
}
// "Why buy from us" strip. kind: 'home' | 'cat' | product index (adjusts the dispatch and sealing lines to the product)
function trustStrip(kind) {
  const i = typeof kind === 'number' ? kind : -1, t = i > -1 ? P[i][3] : '';
  const items = [
    t === 'm' ? ['Genuine cards', 'hand-sorted by us'] : t === 'c' || t === 'g' ? ['Genuine cards', 'checked by hand'] : ['Genuine & factory sealed', 'never repackaged'],
    i > -1 && P[i][5] ? ['Pre-order', 'ships as soon as stock lands'] : i > -1 && SLOW[i] ? ['Ships in 3–5 working days', 'delivered within 7 days'] : ['Same-day dispatch', 'order before 2pm'],
    ['Tracked UK delivery', FREE > 0 ? `free over ${gbp(FREE)}` : `${gbp(SHIP)} per order`],
    ['14-day returns', 'within 14 days of delivery'],
    ['Secure checkout', 'card payments by Stripe'],
  ];
  return `<ul class="tstrip${i > -1 ? ' tsp' : ''}" aria-label="Why buy from us">${items.map(x => `<li><b>${esc(x[0])}</b><span>${esc(x[1])}</span></li>`).join('')}</ul>`;
}
// Reviews: hidden until a provider is chosen in data/settings.json (reviews_provider)
function reviewsSlot() { return REVIEWS ? `<section class="reviews" data-reviews="${esc(REVIEWS)}" aria-label="Customer reviews"></section>` : ''; }
function badge(i) {
  const p = P[i];
  if (!p[2]) return '<span class="bdg out">Sold out</span>';
  if (p[5]) return '<span class="bdg pre">Pre-order</span>';
  return '<span class="bdg in">In stock</span>';
}
// data-* attributes used by /products/shop.js for quick add to cart and Google Ads events
function addAttrs(i) {
  const p = P[i];
  return `data-add data-t="${esc(p[0])}" data-max="${p[6]}" data-price="${p[1]}" data-id="${esc(SLUG[i].slice(0, 50))}" data-cat="${esc(CAT_NAME[p[3]])}"`;
}
function tile(i) {
  const p = P[i];
  const im = IMG[i] ? `<img src="${cdn(i, 480)}" onerror="if(this.src.indexOf('/.netlify/images')>-1)this.src='/${esc(IMG[i])}'" alt="${esc(p[0])}" width="480" height="480" loading="lazy" decoding="async">` : `<span class="none">${esc(CAT_NAME[p[3]])}</span>`;
  const btn = p[2] ? `<button class="qadd" type="button" ${addAttrs(i)}>${p[5] ? 'Pre-order' : 'Add to cart'}</button>` : `<a class="qadd ghost" href="/products/${SLUG[i]}">Sold out</a>`;
  return `<article class="tile"><a class="ti" href="/products/${SLUG[i]}">${im}</a><div class="tm">${badge(i)}<h2><a href="/products/${SLUG[i]}">${esc(p[0])}</a></h2><div class="tp"><b>${money(p[1])}</b>${btn}</div></div></article>`;
}
// in stock (and open pre-orders) first, sold out last; otherwise keep the admin order (newest first)
const byStock = (a, b) => (P[b][2] - P[a][2]) || (a - b);

function catPage(c) {
  const ids = P.map((p, i) => i).filter(c.test).sort(byStock), url = `${SITE}/${c.slug}`;
  const ld = [{
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: c.h1, url, description: c.desc,
    mainEntity: { '@type': 'ItemList', numberOfItems: ids.length, itemListElement: ids.map((i, n) => ({ '@type': 'ListItem', position: n + 1, url: `${SITE}/products/${SLUG[i]}`, name: P[i][0] })) }
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Shop', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: c.menu, item: url }]
  }];
  const first = ids.find(i => IMG[i]);
  const og = first !== undefined ? abs(first) : SITE + '/og-image.png';
  const inN = ids.filter(i => P[i][2]).length;
  return `<!doctype html>
<html lang="en-GB">
<head>
${GTAG}
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.desc)}">
<link rel="canonical" href="${url}">
${ICONS}
<meta property="og:type" content="website">
<meta property="og:site_name" content="International TCG">
<meta property="og:title" content="${esc(c.h1)} | International TCG">
<meta property="og:description" content="${esc(c.desc)}">
<meta property="og:image" content="${og}">
<meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
${FONTS}
<link rel="stylesheet" href="/pages.css">
<link rel="stylesheet" href="/products/product.css">
</head>
<body>
${siteHeader()}
<main class="pp cat"><div class="wrap" style="max-width:1240px">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Shop</a> › <span aria-current="page">${esc(c.menu)}</span></nav>
<header class="chead"><h1>${esc(c.h1)}</h1><p class="intro">${esc(c.intro)}</p>
<p class="count">${ids.length} product${ids.length === 1 ? '' : 's'}${ids.length ? ` · ${inN} available now` : ''}</p></header>
${trustStrip('cat')}
${ids.length ? `<div class="tgrid">${ids.map(tile).join('')}</div>` : `<p class="empty">Nothing here right now. New stock lands every week: <a href="/#shop">browse the full shop</a>.</p>`}
<nav class="catnav" aria-label="More categories"><h2>Shop by category</h2><div>${CAT_PAGES.filter(x => x !== c).map(x => `<a href="/${x.slug}">${esc(x.menu)}</a>`).join('')}<a href="/#shop">Everything</a></div></nav>
</div></main>
${siteFooter()}
<script src="/products/shop.js" defer></script>
<script src="/js/signup.js" defer></script>
</body>
</html>
`;
}

// client script shared by generated pages: cart count, quick add, menu, Google Ads events
const SHOP_JS = `(function () {
  try { sessionStorage.setItem('intcg-trailer', '1'); } catch (e) {}
  function cart() { try { return JSON.parse(localStorage.getItem('intcg_cart') || '{}') || {}; } catch (e) { return {}; } }
  function save(c) { try { localStorage.setItem('intcg_cart', JSON.stringify(c)); } catch (e) {} }
  function count() { var c = cart(), n = 0, el = document.getElementById('cartlink'); for (var k in c) n += c[k]; if (el) el.textContent = n ? 'Cart (' + n + ')' : 'Cart'; }
  function ga(ev, it, q) { try { gtag('event', ev, { currency: 'GBP', value: Math.round(it.price * q * 100) / 100, items: [{ item_id: it.item_id, item_name: it.item_name, item_category: it.item_category, price: it.price, quantity: q }] }); } catch (e) {} }
  window.INTCG = { cart: cart, save: save, count: count, ga: ga };
  count();
  var toast;
  function added(name) {
    if (!toast) { toast = document.createElement('div'); toast.className = 'toast'; toast.setAttribute('role', 'status'); toast.innerHTML = '<span></span><a href="/?cart=1#shop">View cart</a>'; document.body.appendChild(toast); }
    toast.firstChild.textContent = 'Added: ' + name; toast.classList.add('in'); clearTimeout(toast.t); toast.t = setTimeout(function () { toast.classList.remove('in'); }, 3500);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-add]'); if (!b) return;
    var t = b.getAttribute('data-t'), max = parseInt(b.getAttribute('data-max'), 10) || 20, c = cart();
    if ((c[t] || 0) >= max) { b.textContent = 'Max in cart'; return; }
    c[t] = (c[t] || 0) + 1; save(c); count(); added(t);
    ga('add_to_cart', { item_id: b.getAttribute('data-id'), item_name: t, item_category: b.getAttribute('data-cat'), price: parseFloat(b.getAttribute('data-price')) || 0 }, 1);
    var prev = b.getAttribute('data-label') || b.textContent; b.setAttribute('data-label', prev); b.textContent = 'Added'; b.classList.add('on');
    setTimeout(function () { b.textContent = prev; b.classList.remove('on'); }, 1400);
  });
  var tg = document.getElementById('navtoggle'), links = document.getElementById('links');
  if (tg && links) tg.addEventListener('click', function () { var o = links.classList.toggle('open'); tg.setAttribute('aria-expanded', o ? 'true' : 'false'); });
})();
`;

const cdnSrc = (src, w) => '/.netlify/images?url=' + encodeURIComponent('/' + src) + '&w=' + w + '&fm=webp';
function gallery(i) {
  if (!IMG[i] || !PHOTOS[i].length) return '';
  const all = [IMG[i]].concat(PHOTOS[i]);
  return `<div class="thumbs" role="group" aria-label="More photos">${all.map((src, k) => `<button type="button" class="${k ? '' : 'on'}" data-big="${esc(cdnSrc(src, 900))}" data-raw="/${esc(src)}" aria-label="Photo ${k + 1}"><img src="${esc(cdnSrc(src, 160))}" onerror="if(this.src.indexOf('/.netlify/images')>-1)this.src='/${esc(src)}'" alt="" width="80" height="80" loading="lazy"></button>`).join('')}</div>`;
}
function descHTML(i) {
  const d = describe(i); if (!list[i].description && !cardInfo(i)) return '';
  return '<div class="desc">' + d.split(/\n\s*\n/).map(x => `<p>${esc(x.trim())}</p>`).join('') + '</div>';
}
function page(i) {
  const p = P[i], slug = SLUG[i], url = `${SITE}/products/${slug}`, desc = describe(i), hc = homeCat(i);
  const metaDesc = (desc.length > 155 ? desc.slice(0, 152).replace(/\s+\S*$/, '') + '…' : desc);
  const title = `${p[0]} | ${money(p[1])} | International TCG UK`;
  const avail = !p[2] ? 'https://schema.org/OutOfStock' : p[5] ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock';
  const valid = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
  const ld = [{
    '@context': 'https://schema.org', '@type': 'Product', name: p[0], image: [abs(i)], description: desc, sku: slug,
    brand: { '@type': 'Brand', name: 'Pokémon' }, category: CAT_NAME[p[3]],
    offers: {
      '@type': 'Offer', url, priceCurrency: 'GBP', price: p[1].toFixed(2), priceValidUntil: valid, availability: avail,
      itemCondition: 'https://schema.org/NewCondition', seller: { '@type': 'Organization', name: 'International TCG' },
      shippingDetails: {
        '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: (FREE > 0 && p[1] >= FREE ? 0 : SHIP).toFixed(2), currency: 'GBP' },
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'GB' },
        deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: SLOW[i] ? 3 : 0, maxValue: SLOW[i] ? 5 : 1, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: SLOW[i] ? 2 : 3, unitCode: 'DAY' } }
      },
      hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'GB', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 14, returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility' }
    }
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Shop', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: hc ? hc.menu : CAT_PLURAL[p[3]], item: hc ? SITE + '/' + hc.slug : SITE + '/' },
      { '@type': 'ListItem', position: 3, name: p[0], item: url }]
  }];
  const img = IMG[i]
    ? `<img src="${cdn(i, 900)}" onerror="if(this.src.indexOf('/.netlify/images')>-1)this.src='/${esc(IMG[i])}'" alt="${esc(p[0])}" width="900" height="900" fetchpriority="high">`
    : `<span class="none">${esc(CAT_NAME[p[3]])}</span>`;
  const rel = related(i).map(k => `<a href="/products/${SLUG[k]}"><span class="ri">${IMG[k] ? `<img src="${cdn(k, 360)}" onerror="if(this.src.indexOf('/.netlify/images')>-1)this.src='/${esc(IMG[k])}'" alt="" loading="lazy">` : ''}</span><span class="t">${esc(P[k][0])}</span><b>${money(P[k][1])}</b></a>`).join('');
  const buy = p[2]
    ? `<div class="buy"><div class="qty"><button type="button" id="dn" aria-label="One less">−</button><input id="q" type="number" min="1" max="${p[6]}" value="1" aria-label="Quantity"><button type="button" id="up" aria-label="One more">+</button></div>
<button class="btn" id="add" type="button">Add to cart</button><button class="btn ghost" id="now" type="button">${p[5] ? 'Pre-order now' : 'Buy now'}</button></div><p class="ok" id="note" role="status"></p>`
    : `<div class="buy"><a class="btn ghost" href="/#contact">Sold out – ask about restocks</a></div>`;
  return `<!doctype html>
<html lang="en-GB">
<head>
<!-- Google tag (Google Ads) -->
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-N7B5T2RL"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
</script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(metaDesc)}">
<link rel="canonical" href="${url}">
<link rel="icon" href="/favicon.ico?v=2" sizes="any"><link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">
<meta property="og:type" content="product">
<meta property="og:site_name" content="International TCG">
<meta property="og:title" content="${esc(p[0])}">
<meta property="og:description" content="${esc(metaDesc)}">
<meta property="og:image" content="${abs(i)}">
<meta property="og:url" content="${url}">
<meta property="product:price:amount" content="${p[1].toFixed(2)}">
<meta property="product:price:currency" content="GBP">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Saira:ital,wght@0,400;0,500;0,600;0,700;0,800;1,600;1,700;1,800&display=swap">
<link rel="stylesheet" href="/pages.css">
<link rel="stylesheet" href="/products/product.css">
</head>
<body>
${siteHeader()}
<main class="pp"><div class="wrap" style="max-width:1140px">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Shop</a> › ${hc ? `<a href="/${hc.slug}">${esc(hc.menu)}</a>` : `<span>${esc(CAT_PLURAL[p[3]])}</span>`}</nav>
<div class="pd">
<div class="pgal"><div class="ph">${img}</div>${gallery(i)}</div>
<div>
<h1>${esc(p[0])}</h1>
${tags(p) ? `<div class="tags">${tags(p)}</div>` : ''}
<div class="price">${money(p[1])}</div>
<div class="stock${p[2] ? ' in' : ''}">${stockLine(i)}</div>
${buy}
${descHTML(i)}
${p[4] ? `<aside class="jpnote"><b>Japanese cards explained</b><p>Same artwork as the English cards, with Japanese text. Japanese cards are known for their higher print quality and are prized by collectors.</p></aside>` : ''}
<dl class="specs">${specs(i)}</dl>
${trustStrip(i)}
</div>
</div>
${rel ? `<section class="rel"><div class="relh"><h2>You might also like</h2>${hc ? `<a href="/${hc.slug}">Shop all ${esc(hc.menu.toLowerCase().replace(/^pok.mon center/, 'Pokémon Center').replace(/^japanese/, 'Japanese').replace(/^elite/, 'Elite'))} →</a>` : '<a href="/#shop">Shop everything →</a>'}</div><div class="rgrid">${rel}</div></section>` : ''}
</div></main>
${reviewsSlot()}
${p[2] ? `<div class="sbar" id="sbar" aria-hidden="true"><div><b>${money(p[1])}</b><span>${esc(p[0])}</span></div><button class="btn" type="button" id="sadd" tabindex="-1">${p[5] ? 'Pre-order' : 'Add to cart'}</button></div>` : ''}
${siteFooter()}
<script>
(function () {
  var T = ${JSON.stringify(p[0])}, I = ${i}, MAX = ${p[6]}, PRICE = ${p[1]};
  var GA = { item_id: ${JSON.stringify(slug.slice(0, 50))}, item_name: T, item_category: ${JSON.stringify(CAT_NAME[p[3]])}, price: PRICE };
  function ga(ev, q) { try { var it = {}; for (var k in GA) it[k] = GA[k]; it.quantity = q; gtag('event', ev, { currency: 'GBP', value: Math.round(PRICE * q * 100) / 100, items: [it] }); } catch (e) {} }
  ga('view_item', 1);
  /* photo thumbnails */
  var th = document.querySelector('.thumbs'), big = document.querySelector('.ph img');
  if (th && big) th.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    big.onerror = function () { if (big.src.indexOf('/.netlify/images') > -1) big.src = b.getAttribute('data-raw'); };
    big.src = b.getAttribute('data-big');
    [].forEach.call(th.children, function (x) { x.classList.toggle('on', x === b); });
  });
  /* mobile: sticky Add to cart bar once the main button has scrolled out of view */
  var sbar = document.getElementById('sbar'), addb = document.getElementById('add');
  if (sbar && addb && window.IntersectionObserver) {
    document.body.classList.add('has-sbar');
    new IntersectionObserver(function (es) { var show = !es[0].isIntersecting && es[0].boundingClientRect.top < 0; sbar.classList.toggle('in', show); sbar.setAttribute('aria-hidden', show ? 'false' : 'true'); }).observe(addb);
    document.getElementById('sadd').onclick = function () { addb.click(); };
  }
  try { sessionStorage.setItem('intcg-trailer', '1'); } catch (e) {}
  function cart() { try { return JSON.parse(localStorage.getItem('intcg_cart') || '{}') || {}; } catch (e) { return {}; } }
  function count() { var c = cart(), n = 0; for (var k in c) n += c[k]; document.getElementById('cartlink').textContent = n ? 'Cart (' + n + ')' : 'Cart'; }
  count();
  if (${COUNT[i] !== null}) fetch('/.netlify/functions/stock').then(function (r) { return r.json(); }).then(function (d) {
    var n = d.left && d.left[T]; if (!d.tracking || typeof n !== 'number') return;
    MAX = Math.max(1, Math.min(MAX, n)); var s = document.querySelector('.stock');
    if (n <= 0) { s.className = 'stock'; s.innerHTML = '<b>Sold out</b>'; var b = document.querySelector('.buy'); if (b) b.innerHTML = '<a class="btn ghost" href="/#contact">Sold out – ask about restocks</a>'; }
    else if (n <= 5) s.innerHTML = s.innerHTML.replace(/ · only \\d+ left$/, '') + ' · only ' + n + ' left';
  }).catch(function () {});
  var q = document.getElementById('q'); if (!q) return;
  function qty() { var v = Math.max(1, Math.min(MAX, parseInt(q.value, 10) || 1)); q.value = v; return v; }
  document.getElementById('up').onclick = function () { q.value = qty() + 1; qty(); };
  document.getElementById('dn').onclick = function () { q.value = qty() - 1; qty(); };
  q.onchange = qty;
  document.getElementById('add').onclick = function () {
    var c = cart(), n = qty(); c[T] = Math.min(MAX, (c[T] || 0) + n); ga('add_to_cart', n);
    try { localStorage.setItem('intcg_cart', JSON.stringify(c)); } catch (e) {}
    location.href = '/?cart=1#shop';
  };
  document.getElementById('now').onclick = function () {
    var b = this, T0 = b.textContent, note = document.getElementById('note'); b.disabled = true; b.textContent = 'Opening checkout…'; note.textContent = '';
    ga('begin_checkout', qty());
    fetch('/.netlify/functions/create-checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ i: I, t: T, q: qty() }] }) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) { if (res.ok && res.d.url) { location.href = res.d.url; return; } throw new Error(res.d.error || 'Checkout is unavailable right now.'); })
      .catch(function (err) { note.textContent = err.message + ' Please try again or email ' + ${JSON.stringify(EMAIL)} + '.'; b.disabled = false; b.textContent = T0; });
  };
})();
</script>
<script src="/products/shop.js" defer></script>
<script src="/js/signup.js" defer></script>
</body>
</html>
`;
}

const pdir = path.join(root, 'products');
fs.rmSync(pdir, { recursive: true, force: true });
fs.mkdirSync(pdir, { recursive: true });
fs.writeFileSync(path.join(pdir, 'product.css'), PAGE_CSS.trim() + '\n');
P.forEach((p, i) => fs.writeFileSync(path.join(pdir, SLUG[i] + '.html'), page(i)));
fs.writeFileSync(path.join(pdir, 'shop.js'), SHOP_JS);
CAT_PAGES.forEach(c => fs.writeFileSync(path.join(root, c.slug + '.html'), catPage(c)));

// ---- 4) shop-wide settings in the hand-written pages: contact email, footer, company details, trust strip ----
function applySettings(h) {
  return h
    .replace(/<a data-email([^>]*?)href="mailto:[^"]*"([^>]*)>[^<]*<\/a>/g, (m, a, b) => `<a data-email${a}href="mailto:${esc(EMAIL)}"${b}>${esc(EMAIL)}</a>`)
    .replace(/var EMAIL = "[^"]*";/g, () => `var EMAIL = ${JSON.stringify(EMAIL)};`)
    .replace(/var FREE = [0-9.]+;/g, () => `var FREE = ${FREE};`)
    .replace(/<span data-free>[^<]*<\/span>/g, () => `<span data-free>${gbp(FREE)}</span>`)
    .replace(/("email": )"[^"]*"/g, (m, a) => a + JSON.stringify(EMAIL))
    .replace(/<!--FOOTER-->[\s\S]*?<!--\/FOOTER-->/g, () => '<!--FOOTER-->' + siteFooter() + '<!--/FOOTER-->')
    .replace(/<!--COMPANY-->[\s\S]*?<!--\/COMPANY-->/g, () => '<!--COMPANY-->' + esc(COMPANY_LINE) + '<!--/COMPANY-->')
    .replace(/<!--TRUST-->[\s\S]*?<!--\/TRUST-->/g, () => '<!--TRUST-->' + trustStrip('home') + '<!--/TRUST-->')
    .replace(/<!--REVIEWS-->[\s\S]*?<!--\/REVIEWS-->/g, () => '<!--REVIEWS-->' + reviewsSlot() + '<!--/REVIEWS-->');
}
['index.html', 'sell.html', 'terms.html', 'privacy.html', 'delivery-returns.html', 'thanks.html'].forEach(f => {
  const fp = path.join(root, f); if (!fs.existsSync(fp)) return;
  const h = fs.readFileSync(fp, 'utf8'), n = applySettings(h);
  if (n !== h) fs.writeFileSync(fp, n);
});

// ---- 5) sitemap + Google Merchant Center feed ----
const today = new Date().toISOString().slice(0, 10);
const fixed = [['/', 'daily', '1.0']].concat(CAT_PAGES.map(c => ['/' + c.slug, 'daily', '0.9']), [['/sell', 'monthly'], ['/delivery-returns', 'yearly'], ['/terms', 'yearly'], ['/privacy', 'yearly']]);
const urls = fixed.map(u => `  <url><loc>${SITE}${u[0]}</loc><changefreq>${u[1]}</changefreq>${u[2] ? `<priority>${u[2]}</priority>` : ''}</url>`)
  .concat(SLUG.map(s => `  <url><loc>${SITE}/products/${s}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`));
fs.writeFileSync(path.join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);

// Pre-orders are left out of the feed: Google needs a confirmed release date for those.
const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const items = P.map((p, i) => i).filter(i => !P[i][5] && IMG[i]).map(i => {
  const p = P[i];
  return `<item>
<g:id>${x(SLUG[i]).slice(0, 50)}</g:id>
<title>${x(p[0]).slice(0, 150)}</title>
<description>${x(describe(i))}</description>
<link>${SITE}/products/${SLUG[i]}</link>
<g:image_link>${x(abs(i))}</g:image_link>${PHOTOS[i].slice(0, 10).map(ph => `\n<g:additional_image_link>${x(SITE + '/' + encodeURI(ph))}</g:additional_image_link>`).join('')}
<g:availability>${p[2] ? 'in_stock' : 'out_of_stock'}</g:availability>
<g:price>${p[1].toFixed(2)} GBP</g:price>
<g:condition>new</g:condition>
<g:brand>Pokémon</g:brand>
<g:identifier_exists>no</g:identifier_exists>
<g:product_type>${x(CAT_PLURAL[p[3]])}</g:product_type>
<g:min_handling_time>${SLOW[i] ? 3 : 0}</g:min_handling_time>
<g:max_handling_time>${SLOW[i] ? 5 : 1}</g:max_handling_time>
<g:shipping><g:country>GB</g:country><g:price>${(FREE > 0 && p[1] >= FREE ? 0 : SHIP).toFixed(2)} GBP</g:price></g:shipping>
</item>`;
});
fs.writeFileSync(path.join(root, 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>International TCG</title>
<link>${SITE}/</link>
<description>Pokémon TCG booster boxes, ETBs, packs and singles, shipped from the UK</description>
${items.join('\n')}
</channel>
</rss>
`);

console.log('Built ' + CAT_PAGES.length + ' category pages (' + CAT_PAGES.map(c => c.slug + ': ' + P.filter((p, i) => c.test(i)).length).join(', ') + ').');
console.log('Stock counted on ' + COUNT.filter(c => c !== null).length + ' products. Built ' + P.length + ' products (' + Object.keys(IMG).length + ' with photos), ' + P.length + ' product pages, ' + items.length + ' feed items');
