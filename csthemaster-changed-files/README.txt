International TCG - int-tcg.com (Netlify + Stripe Checkout)

Files
  index.html                          the site
  data/products.json                  THE PRODUCT LIST (edit it at int-tcg.com/admin)
  admin/                              the shop admin page (Decap CMS)
  thanks.html                         page customers land on after paying
  sell.html                           sell-to-us page with request form (photos allowed)
  terms.html, privacy.html, delivery-returns.html   legal pages (pages.css styles them)
  netlify/functions/create-checkout.js  creates the Stripe payment page from the cart
  scripts/sync-products.js            on each deploy, copies data/products.json into index.html and the checkout,
                                      builds a page per product at int-tcg.com/products/<name>, and rebuilds
                                      sitemap.xml and the Google Shopping feed at int-tcg.com/feed.xml
  products/, feed.xml                 made automatically on each deploy (not stored in GitHub)
  category pages                      also made on each deploy from products.json (not stored in GitHub):
                                      /japanese-booster-boxes /elite-trainer-boxes /booster-packs /pokemon-center-exclusives
                                      /bundles-and-tins /mystery-packs /singles /pre-orders
                                      Which products go where is set in CAT_PAGES in scripts/sync-products.js.
  netlify.toml                        tells Netlify how to build

Netlify environment variables (Project configuration > Environment variables)
  STRIPE_SECRET_KEY    required. sk_test_... to test, sk_live_... to take real payments
  SHIPPING_GBP         optional. UK delivery charge. Default 3.99
  (free delivery threshold is now in data/settings.json: free_delivery_over, 0 = never free)

To add a product, change a price or mark something sold out: go to int-tcg.com/admin,
log in with GitHub, edit Shop > Products, click Publish. The site updates in about a minute.
Note: deploy from GitHub (or Netlify CLI). Drag-and-drop uploads do not run the checkout function.
Contact email, company details and reviews widget: data/settings.json (or /admin > Shop > Settings).
Change contact_email there once and every page, footer and message updates on the next deploy.

Forms (contact, newsletter, sell request) go to Netlify Forms: Netlify > Forms.
Turn on email alerts there (Forms > Form notifications) so each one lands in your inbox.
Business address for the legal pages: edit "Kent, United Kingdom" in terms.html and privacy.html.
If you change delivery prices, also update the wording in delivery-returns.html and the cart note in index.html.

Google Ads / Google Shopping
  Every product has its own page, e.g. int-tcg.com/products/ascended-heroes-booster-bundle-6-pack
  The address comes from the product name, so renaming a product changes its address (update any ads that use it).
  Merchant Center: add a scheduled feed with the URL https://int-tcg.com/feed.xml (pre-orders are left out).

Live orders and stock
  int-tcg.com/admin/orders.html (or the "Live orders" button in /admin) lists paid Stripe orders, refreshing every 30 seconds.
    It uses the same GitHub login as /admin: log in to /admin first in the same browser. No extra password.
  Stock counting is per product: in /admin > Shop > Products, switch "Count stock" on for a product.
    Its "Stock count" is then the starting number: products sell out at 0, customers can't buy
    more than you have, and paid orders count the number down automatically. Typing a new number in /admin
    restarts counting from that number. Products with Count stock off (or a blank count) are not counted.
    Live counts are kept in Netlify Blobs (built into Netlify, nothing to set up). Orders are counted when the
    customer reaches the thank-you page, and any missed ones are caught the next time the orders page is opened.

Email signups ("New drops & restocks first")
  Footer form on every shop page plus a once-per-visitor popup (js/signup.js): after 30 seconds, or when the
  mouse leaves the window on a computer. Never in the first 10 seconds on phones. Signups land in Netlify > Forms > newsletter,
  with a "source" field saying footer or popup and which page.
Homepage rows
  "New in": tick New in on products in /admin (if none are ticked, the newest in-stock products show).
  "Back in stock": tick Back in stock; the row only appears when at least one ticked product is in stock.
