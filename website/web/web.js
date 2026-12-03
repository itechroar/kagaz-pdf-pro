(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); } else { root.KagazWeb = factory(); root.KagazWeb.init(root.document, root); }
})(typeof self !== 'undefined' ? self : this, function () {
  var KEY = 'kagaz.web.server';

  function isPrivateHost(host) {
    var h = host.toLowerCase();
    if (h === 'localhost' || h === '10.0.2.2' || /\.local$/.test(h)) { return true; }
    var p = h.split('.').map(Number);
    if (p.length !== 4 || p.some(function (n) { return !(n >= 0 && n <= 255); })) { return false; }
    return p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254);
  }

  /** A server origin from what a person typed, or null. Plain http is accepted only for private hosts. */
  function normalize(input) {
    var text = String(input || '').trim();
    if (!text) { return null; }
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) { text = (isPrivateHost(text.split('/')[0].split(':')[0]) ? 'http://' : 'https://') + text; }
    var url;
    try { url = new URL(text); } catch (e) { return null; }
    if (url.protocol === 'http:' && !isPrivateHost(url.hostname)) { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') { return null; }
    return url.origin;
  }

  function init(doc, win) {
    var $ = function (id) { return doc.getElementById(id); };
    var input = $('server'), result = $('result'), state = $('state'), user = $('openUser'), admin = $('openAdmin');
    function remembered() { try { return win.localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
    function remember(v) { try { win.localStorage.setItem(KEY, v); } catch (e) { /* storage blocked: the address is simply not kept */ } }

    function enable(origin) {
      user.href = origin + '/'; admin.href = origin + '/admin-dashboard.html';
      user.removeAttribute('aria-disabled'); admin.removeAttribute('aria-disabled');
    }
    function disable() { user.href = admin.href = '#'; user.setAttribute('aria-disabled', 'true'); admin.setAttribute('aria-disabled', 'true'); }

    function setState(text, cls) { state.textContent = text; state.className = 'state ' + cls; }

    /** A no-cors request resolves for any server that answers and rejects when none is reachable. */
    function check() {
      var origin = normalize(input.value);
      disable();
      if (!origin) { result.textContent = 'Enter a valid address. Plain http works only for addresses on your own network; use https otherwise.'; return Promise.resolve(false); }
      if (win.location.protocol === 'https:' && origin.indexOf('http:') === 0 && !/^http:\/\/(localhost|127\.)/.test(origin)) {
        result.textContent = 'This page is secure (https), so the browser blocks a plain http server here. Open the server address directly, or use an https address.';
        enable(origin); return Promise.resolve(false);
      }
      result.textContent = 'Checking…';
      return win.fetch(origin + '/login.html', {mode: 'no-cors', cache: 'no-store'}).then(function () {
        remember(origin); input.value = origin; enable(origin);
        result.textContent = 'Connected to ' + origin + '.'; setState('Online: your server is reachable. Use the online side for every feature.', 'good');
        return true;
      }).catch(function () {
        result.textContent = 'Could not reach ' + origin + '. Check the address and that the server is running.';
        setState('Server not reachable. The local side still works.', 'warn');
        return false;
      });
    }

    var fromLink = new URLSearchParams(win.location.search).get('server');
    input.value = normalize(fromLink) || remembered();
    $('check').addEventListener('click', check);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { check(); } });
    win.addEventListener('offline', function () { setState('You are offline. The local side still works.', 'warn'); });
    win.addEventListener('online', function () { if (input.value) { check(); } });
    if (!win.navigator.onLine) { setState('You are offline. The local side still works.', 'warn'); }
    else if (input.value) { check(); }
    else { setState('Enter your server address to use every feature, or open the local tools.', 'warn'); }
  }

  return {normalize: normalize, isPrivateHost: isPrivateHost, init: init};
});
