/* "New drops & restocks first" email signup.
   - Footer forms marked data-signup post to the Netlify form "newsletter".
   - A popup shows once per visitor: after 30 seconds, or on exit intent (desktop only, not in the first 5 seconds).
     On phones it never shows in the first 10 seconds (the 30-second timer covers that).
   - Never shown while the cart is open, during the intro, or after the visitor has signed up or closed it. */
(function () {
  var KEY = 'intcg_signup';
  function get() { try { return localStorage.getItem(KEY); } catch (e) { return 'x'; } }
  function set(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  var mobile = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  var t0 = Date.now();

  function post(email, source) {
    var body = 'form-name=newsletter&email=' + encodeURIComponent(email) + '&source=' + encodeURIComponent(source) + '&bot-field=';
    return fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body })
      .then(function (r) { if (!r.ok) throw new Error('send'); });
  }
  function wire(form, source, done) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = form.querySelector('input[type=email]'), out = form.querySelector('.sgout') || form.parentNode.querySelector('.sgout');
      var v = (input.value || '').trim();
      if (!/.+@.+\..+/.test(v)) { if (out) out.textContent = 'Enter a valid email address.'; input.focus(); return; }
      if (out) out.textContent = 'Sending…';
      post(v, source + ' ' + location.pathname).then(function () {
        set('done'); form.reset(); if (out) out.textContent = 'You\'re on the list. We\'ll email you when new stock lands.';
        try { gtag('event', 'sign_up', { method: 'newsletter_' + source }); } catch (x) {}
        if (done) done();
      }).catch(function () { if (out) out.textContent = 'That did not send. Please try again.'; });
    });
  }
  [].forEach.call(document.querySelectorAll('form[data-signup]'), function (f) { wire(f, 'footer'); });

  /* popup */
  if (get()) return;
  var css = '.sgpop{position:fixed;inset:0;z-index:9500;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.66);opacity:0;transition:opacity .25s}' +
    '.sgpop.in{opacity:1}.sgbox{position:relative;width:min(440px,100%);background:#0c0c0c;color:#f4efe6;border:1px solid #2b2b2b;border-top:3px solid #e8202e;border-radius:10px;padding:28px 24px 24px;font-family:Saira,Arial,sans-serif;box-shadow:0 30px 80px -20px rgba(0,0,0,.9)}' +
    '.sgbox h2{border:0;padding:0;margin:0 0 8px;font:italic 800 28px/1.1 Saira,Arial,sans-serif}.sgbox h2 em{color:#e8202e;font-style:inherit}.sgbox p{margin:0 0 18px;color:#bdbdbd;font-size:15px;line-height:1.55}' +
    '.sgbox form{display:flex;gap:8px;flex-wrap:wrap;margin:0}.sgbox input{flex:1 1 200px;min-width:0;font:400 16px Saira,Arial,sans-serif;color:#f4efe6;background:#141414;border:1px solid #2b2b2b;border-radius:6px;padding:13px 12px}' +
    '.sgbox input:focus{outline:none;border-color:#e8202e}.sgbox button[type=submit]{font:600 15px/1 Saira,Arial,sans-serif;background:#e8202e;color:#fff;border:0;border-radius:6px;padding:14px 18px;cursor:pointer}' +
    '.sgbox button[type=submit]:hover{background:#c4141f}.sgx{position:absolute;top:8px;right:8px;width:36px;height:36px;background:none;border:0;color:#9b9b9b;font-size:22px;cursor:pointer}.sgx:hover{color:#fff}' +
    '.sgbox .sgout{min-height:1.4em;margin:10px 0 0;font-size:14px;color:#ff6b76}.sgbox small{display:block;margin-top:10px;color:#7a7a7a;font-size:12px}';
  var shown = false, timer;
  function busy() {
    var pm = document.getElementById('pm'); if (pm && !pm.hidden && document.body.contains(pm)) return true;
    var dr = document.getElementById('drawer'); if (dr && dr.classList.contains('open')) return true;
    if (document.querySelector('.qv.open, .qv.in')) return true;
    return false;
  }
  function show() {
    if (shown || get()) return;
    if (busy()) { clearTimeout(timer); timer = setTimeout(show, 8000); return; }
    shown = true; set('seen');
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var d = document.createElement('div'); d.className = 'sgpop'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'sgh');
    d.innerHTML = '<div class="sgbox"><button class="sgx" type="button" aria-label="Close">×</button><h2 id="sgh">New drops &amp; restocks <em>first.</em></h2>' +
      '<p>Be the first to hear when new sets land and sold-out boxes come back in stock.</p>' +
      '<form novalidate><input type="email" name="email" placeholder="Email address" autocomplete="email" aria-label="Email address" required><button type="submit">Sign me up</button></form>' +
      '<p class="sgout" role="status"></p><small>No spam. Unsubscribe any time. See our <a href="/privacy" style="color:#9b9b9b">privacy policy</a>.</small></div>';
    document.body.appendChild(d);
    var prev = document.activeElement;
    function close() { d.classList.remove('in'); setTimeout(function () { d.remove(); }, 250); document.removeEventListener('keydown', esc); if (prev && prev.focus) prev.focus(); }
    function esc(e) { if (e.key === 'Escape') close(); }
    d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('.sgx')) close(); });
    document.addEventListener('keydown', esc);
    wire(d.querySelector('form'), 'popup', function () { setTimeout(close, 2200); });
    requestAnimationFrame(function () { d.classList.add('in'); d.querySelector('input').focus({ preventScroll: true }); });
  }
  timer = setTimeout(show, 30000);
  if (!mobile) document.addEventListener('mouseout', function (e) {
    if (!e.relatedTarget && e.clientY <= 0 && Date.now() - t0 > 5000) show();
  });
})();
