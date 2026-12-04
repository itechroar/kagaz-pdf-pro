(function () {
  var TABS = [
    ['dashboard', 'Dashboard'], ['catalogue', 'All tools', 'tools.html'], ['pdf', 'PDF tools', 'pdf-tools.html'],
    ['utilities', 'Utilities', 'utilities.html'], ['images', 'Image tools', 'images.html'], ['convert', 'Convert files', 'converters.html'],
    ['einvoice', 'E-invoices', 'einvoice.html'], ['documents', 'Create documents', 'documents.html'],
    ['switches', 'Tool switches'], ['activity', 'Activity log'], ['checks', 'PDF checks (needs server)', null]
  ];
  var ACTIVITY = 'kagaz.activity', SWITCHES = 'kagaz.switches';
  var tabsEl = document.getElementById('wstabs'), main = document.getElementById('wsmain'), net = document.getElementById('wsnet');
  var panes = {}, current = null;

  function read(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || fallback); } catch (e) { return JSON.parse(fallback); } }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage blocked: the setting lasts until reload */ } }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) { e.textContent = text; } if (cls) { e.className = cls; } return e; }

  function stat(value, label) { var d = el('div', null, 'stat'); d.appendChild(el('b', value)); d.appendChild(el('span', label)); return d; }

  function dashboard(pane) {
    var log = read(ACTIVITY, '[]'), today = new Date().setHours(0, 0, 0, 0), perPage = {};
    log.forEach(function (e) { perPage[e.page] = (perPage[e.page] || 0) + 1; });
    var top = Object.keys(perPage).sort(function (a, b) { return perPage[b] - perPage[a]; }).slice(0, 5);
    pane.textContent = '';
    pane.appendChild(el('h1', 'Dashboard'));
    pane.appendChild(el('p', 'What this browser has done. It is kept on this device only.', 'hint'));
    var stats = el('div', null, 'stats');
    stats.appendChild(stat(String(log.length), 'files produced'));
    stats.appendChild(stat(String(log.filter(function (e) { return e.t >= today; }).length), 'today'));
    stats.appendChild(stat(String(Object.keys(read(SWITCHES, '{}')).length), 'tools switched off'));
    stats.appendChild(stat(navigator.onLine ? 'Online' : 'Offline', 'connection'));
    pane.appendChild(stats);
    pane.appendChild(el('h2', 'Most used'));
    if (!top.length) { pane.appendChild(el('p', 'Nothing yet. Open a tool tab and run one.', 'hint')); }
    var t = el('table'); top.forEach(function (p) { var r = el('tr'); r.appendChild(el('td', p)); r.appendChild(el('td', String(perPage[p]))); t.appendChild(r); }); pane.appendChild(t);
  }

  function switches(pane) {
    var off = read(SWITCHES, '{}'), data = window.KAGAZ_TOOLS, box = el('div', null, 'switches'), seen = {};
    pane.textContent = '';
    pane.appendChild(el('h1', 'Tool switches'));
    pane.appendChild(el('p', 'Hide tools you do not use from the All tools list. This applies to this browser only.', 'hint'));
    data.forEach(function (cat) {
      var group = el('div'); group.appendChild(el('h3', cat[0]));
      cat[1].forEach(function (it) {
        if (it[1] === 'p' || seen[it[0]] || !window.KAGAZ_OFFLINE.target(it)) { return; }
        seen[it[0]] = 1;
        var label = el('label'), cb = el('input'); cb.type = 'checkbox'; cb.checked = !off[it[0]];
        cb.addEventListener('change', function () { if (cb.checked) { delete off[it[0]]; } else { off[it[0]] = 1; } write(SWITCHES, off); });
        label.appendChild(cb); label.appendChild(document.createTextNode(' ' + it[0])); group.appendChild(label);
      });
      box.appendChild(group);
    });
    pane.appendChild(box);
  }

  function activity(pane) {
    var log = read(ACTIVITY, '[]').slice().reverse();
    pane.textContent = '';
    pane.appendChild(el('h1', 'Activity log'));
    pane.appendChild(el('p', 'Files produced in this browser, newest first. Nothing here is uploaded.', 'hint'));
    var clear = el('button', 'Clear the log'); clear.type = 'button';
    clear.addEventListener('click', function () { write(ACTIVITY, []); activity(pane); });
    pane.appendChild(clear);
    var t = el('table'), head = el('tr');
    ['When', 'Tool page', 'File'].forEach(function (h) { head.appendChild(el('th', h)); }); t.appendChild(head);
    log.slice(0, 200).forEach(function (e) {
      var r = el('tr'); r.appendChild(el('td', new Date(e.t).toLocaleString())); r.appendChild(el('td', e.page + (e.tool ? ' #' + e.tool : ''))); r.appendChild(el('td', e.file)); t.appendChild(r);
    });
    pane.appendChild(t);
  }

  var NATIVE = {dashboard: dashboard, switches: switches, activity: activity};

  function show(id) {
    current = id;
    Array.prototype.forEach.call(tabsEl.children, function (b) { b.classList.toggle('on', b.getAttribute('data-id') === id); });
    Object.keys(panes).forEach(function (k) { panes[k].hidden = k !== id; });
    var tab = TABS.filter(function (t) { return t[0] === id; })[0];
    if (!panes[id]) {
      var node;
      if (tab[2]) { node = el('iframe'); node.name = 'kagaz-local'; node.title = tab[1]; node.src = tab[2] + '?local=1'; }
      else { node = el('div', null, 'pane'); }
      main.appendChild(node); panes[id] = node;
    }
    panes[id].hidden = false;
    if (NATIVE[id]) { NATIVE[id](panes[id]); }
    try { history.replaceState(null, '', '#' + id); } catch (e) { /* not fatal */ }
  }

  TABS.forEach(function (t) {
    var b = el('button', t[1]); b.type = 'button'; b.setAttribute('data-id', t[0]);
    if (t[2] === null) { b.disabled = true; b.title = 'PDF checks use a server, so they are not part of the browser workspace.'; }
    else { b.addEventListener('click', function () { show(t[0]); }); }
    tabsEl.appendChild(b);
  });
  function paintNet() { net.textContent = navigator.onLine ? 'Online' : 'Offline'; net.className = 'wsstate ' + (navigator.onLine ? 'on' : 'off'); }
  window.addEventListener('online', paintNet); window.addEventListener('offline', paintNet); paintNet();
  window.addEventListener('storage', function () { if (NATIVE[current]) { NATIVE[current](panes[current]); } });
  var start = (location.hash || '').slice(1);
  show(TABS.some(function (t) { return t[0] === start && t[2] !== null; }) ? start : 'dashboard');
})();
