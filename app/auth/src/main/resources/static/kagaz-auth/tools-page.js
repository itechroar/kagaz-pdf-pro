(function () {
  var CATS = window.KAGAZ_TOOLS, OFFLINE = window.KAGAZ_OFFLINE;
  var OFFLINE_ONLY = !!window.KAGAZ_OFFLINE_ONLY, LINKS = OFFLINE_ONLY || !!window.KAGAZ_TOOL_LINKS;
  var PAGES = {'Image tools': '/images.html', 'Utilities': '/utilities.html', 'Create documents': '/documents.html', 'PDF checks': '/pdf-checks.html', 'Convert files': '/converters.html', 'Convert files (basic)': '/converters.html', 'E-invoices': '/einvoice.html'};
  var LABEL = {a: 'Available', c: 'Via Convert', p: 'Not yet'};
  var KEY = 'kagaz.toolsMode';
  var root = document.getElementById('cats'), q = document.getElementById('q'), count = document.getElementById('count');
  var modeBox = document.getElementById('mode'), net = document.getElementById('net');

  /** Tools switched off in the browser workspace on this device. */
  function switchedOff() { try { return JSON.parse(localStorage.getItem('kagaz.switches') || '{}'); } catch (e) { return {}; } }

  function savedMode() { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } }
  function saveMode(m) { try { localStorage.setItem(KEY, m); } catch (e) { /* private window: the choice lasts until reload */ } }
  var mode = OFFLINE_ONLY ? 'offline' : savedMode();

  /** Offline when chosen, or on auto with no connection. */
  function useOffline() { return OFFLINE_ONLY || mode === 'offline' || (mode === 'auto' && !navigator.onLine); }

  function serverHref(it) {
    if (!LINKS) { return null; }
    if (it[3]) { return '/' + it[3]; }
    return PAGES[it[2]] || null;
  }
  function localHref(path) { return OFFLINE_ONLY ? path : '/' + path; }
  function offlineHref(it) { return OFFLINE ? OFFLINE.target(it) : null; }

  function badge(text, cls) { var e = document.createElement('em'); e.textContent = text; e.className = cls; return e; }

  function render() {
    var term = q.value.trim().toLowerCase(), shown = 0, off = useOffline(), offlineCount = 0, hidden = OFFLINE_ONLY ? switchedOff() : {};
    root.textContent = '';
    CATS.forEach(function (cat) {
      var items = cat[1].filter(function (it) { return !hidden[it[0]] && (!term || (it[0] + ' ' + (it[2] || '') + ' ' + cat[0]).toLowerCase().indexOf(term) !== -1); });
      if (!items.length) { return; }
      var sec = document.createElement('section'), h = document.createElement('h2'), ul = document.createElement('ul');
      h.textContent = cat[0]; ul.className = 'tools';
      items.forEach(function (it) {
        var li = document.createElement('li'), label = it[0] + (it[2] ? ' (' + it[2] + ')' : '');
        var local = it[1] === 'p' ? null : offlineHref(it), remote = it[1] === 'p' ? null : serverHref(it);
        var href = off ? local : (remote || local);
        var name = href && LINKS ? document.createElement('a') : document.createElement('span');
        if (href && LINKS) { name.href = off || !remote ? localHref(local) : remote; }
        name.textContent = label;
        li.appendChild(name);
        var tags = document.createElement('span'); tags.className = 'tags';
        if (it[1] === 'p') { tags.appendChild(badge(LABEL.p, 's-p')); }
        else if (off && !local) { li.className = 'needs-server'; tags.appendChild(badge('Needs the server', 's-p')); }
        else { tags.appendChild(badge(local ? 'Works offline' : LABEL[it[1]], local ? 's-a' : 's-' + it[1])); }
        if (!off && local && remote && LINKS) {
          var alt = document.createElement('a'); alt.href = localHref(local); alt.textContent = 'on this device'; alt.className = 'alt'; tags.appendChild(alt);
        }
        if (local) { offlineCount++; }
        li.appendChild(tags); ul.appendChild(li); shown++;
      });
      sec.appendChild(h); sec.appendChild(ul); root.appendChild(sec);
    });
    count.textContent = shown + ' tools' + (term ? ' match' : '') + ' · ' + offlineCount + ' work offline';
  }

  function paintNet() {
    if (!net) { return; }
    net.textContent = OFFLINE_ONLY ? 'Everything here runs on this device.' : useOffline()
      ? 'Showing tools that run on this device. Your files never leave it.'
      : 'Online: tools open in the app on the server. "on this device" runs the same tool offline.';
  }

  if (modeBox) {
    if (OFFLINE_ONLY) { modeBox.hidden = true; }
    Array.prototype.forEach.call(modeBox.querySelectorAll('input[name=mode]'), function (r) {
      r.checked = r.value === mode;
      r.addEventListener('change', function () { mode = r.value; saveMode(mode); paintNet(); render(); });
    });
  }
  window.addEventListener('online', function () { paintNet(); render(); });
  window.addEventListener('offline', function () { paintNet(); render(); });
  q.addEventListener('input', render); paintNet(); render();
})();
