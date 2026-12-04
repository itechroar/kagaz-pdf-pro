(function () {
  var WS = window.KAGAZ_WS, ACTIVITY = 'kagaz.activity', HIDDEN = 'kagaz.ws.hidden';
  var POPULAR = ['merge', 'split', 'compress', 'sign', 'photos-to-pdf', 'to-images'];
  var view = document.getElementById('view'), crumb = document.getElementById('crumb'), groupsNav = document.getElementById('groups'), q = document.getElementById('q');

  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) { e.textContent = text; } if (cls) { e.className = cls; } return e; }
  function read(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || fallback); } catch (e) { return JSON.parse(fallback); } }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable: setting lasts for this tab only */ } }
  function visible(t) { return !read(HIDDEN, '{}')[t.id]; }
  function byId(id) { return WS.all.filter(function (t) { return t.id === id; })[0]; }
  function matches(t, term) { return !term || (t.name + ' ' + t.desc + ' ' + t.group).toLowerCase().indexOf(term) >= 0; }

  function sidebar() {
    var term = q.value.trim().toLowerCase(), current = (location.hash.match(/^#t\/(.+)$/) || [])[1], first = null;
    groupsNav.textContent = '';
    WS.groups.forEach(function (g) {
      var tools = g[2].filter(function (t) { return visible(t) && matches(t, term); });
      if (!tools.length) { return; }
      var d = el('details'), s = el('summary', g[0]);
      s.appendChild(el('span', String(tools.length)));
      d.appendChild(s);
      d.open = !!term || tools.some(function (t) { return t.id === current; });
      tools.forEach(function (t) {
        var a = el('a', t.name); a.href = '#t/' + t.id; a.title = t.desc;
        if (t.id === current) { a.className = 'on'; }
        if (!first) { first = t; }
        d.appendChild(a);
      });
      groupsNav.appendChild(d);
    });
    if (!groupsNav.firstChild) { groupsNav.appendChild(el('p', 'No tool matches. Clear the search to see all.', 'hint')); }
    return first;
  }

  function tiles(list) {
    var box = el('div', null, 'tiles');
    list.forEach(function (t) { var a = el('a', null, 'tile'); a.href = '#t/' + t.id; a.appendChild(el('b', t.name)); a.appendChild(el('span', t.desc)); box.appendChild(a); });
    return box;
  }

  function home() {
    crumb.textContent = ''; crumb.appendChild(el('b', 'Tools'));
    view.textContent = '';
    var page = el('div', null, 'page'), log = read(ACTIVITY, '[]'), today = new Date().toDateString();
    page.appendChild(el('h1', 'What do you want to do?'));
    page.appendChild(el('p', 'Pick a tool. Your files stay in this browser and are never uploaded.', 'hint'));
    var stats = el('div', null, 'stats');
    [[log.length, 'files made'], [log.filter(function (e) { return new Date(e.t).toDateString() === today; }).length, 'today']].forEach(function (s) {
      var d = el('div'); d.appendChild(el('b', String(s[0]))); d.appendChild(document.createTextNode(s[1])); stats.appendChild(d);
    });
    page.appendChild(stats);
    var pop = POPULAR.map(byId).filter(function (t) { return t && visible(t); });
    if (pop.length) { page.appendChild(el('h2', 'Popular')); page.appendChild(tiles(pop)); }
    WS.groups.forEach(function (g) {
      var tools = g[2].filter(visible); if (!tools.length) { return; }
      page.appendChild(el('h2', g[0])); page.appendChild(el('p', g[1], 'hint')); page.appendChild(tiles(tools));
    });
    view.appendChild(page);
  }

  function tool(t) {
    crumb.textContent = ''; crumb.appendChild(el('b', t.name)); crumb.appendChild(el('span', t.desc));
    view.textContent = '';
    var f = el('iframe'); f.title = t.name; f.name = 'kagaz-local'; f.src = WS.src(t);
    view.appendChild(f);
  }

  function activity() {
    crumb.textContent = ''; crumb.appendChild(el('b', 'Activity'));
    view.textContent = '';
    var page = el('div', null, 'page'), log = read(ACTIVITY, '[]').slice().reverse();
    page.appendChild(el('h1', 'Activity'));
    page.appendChild(el('p', 'Files made in this browser, newest first. Nothing here is uploaded.', 'hint'));
    var clear = el('button', 'Clear the list'); clear.type = 'button';
    clear.addEventListener('click', function () { write(ACTIVITY, []); activity(); });
    page.appendChild(clear);
    var t = el('table'), head = el('tr');
    ['When', 'Tool', 'File'].forEach(function (h) { head.appendChild(el('th', h)); }); t.appendChild(head);
    log.slice(0, 200).forEach(function (e) {
      var tl = WS.byPage(e.page, e.tool, e.card), r = el('tr');
      r.appendChild(el('td', new Date(e.t).toLocaleString())); r.appendChild(el('td', tl ? tl.name : e.page)); r.appendChild(el('td', e.file));
      t.appendChild(r);
    });
    page.appendChild(t); view.appendChild(page);
  }

  function settings() {
    crumb.textContent = ''; crumb.appendChild(el('b', 'Hide tools'));
    view.textContent = '';
    var page = el('div', null, 'page'), off = read(HIDDEN, '{}'), grid = el('div', null, 'hidegrid');
    page.appendChild(el('h1', 'Hide tools'));
    page.appendChild(el('p', 'Untick the tools you never use. They disappear from the list. This applies to this browser only.', 'hint'));
    WS.groups.forEach(function (g) {
      var box = el('div'); box.appendChild(el('h3', g[0]));
      g[2].forEach(function (t) {
        var label = el('label'), cb = el('input'); cb.type = 'checkbox'; cb.checked = !off[t.id];
        cb.addEventListener('change', function () { if (cb.checked) { delete off[t.id]; } else { off[t.id] = 1; } write(HIDDEN, off); sidebar(); });
        label.appendChild(cb); label.appendChild(document.createTextNode(t.name)); box.appendChild(label);
      });
      grid.appendChild(box);
    });
    page.appendChild(grid); view.appendChild(page);
  }

  function route() {
    var h = location.hash, m = h.match(/^#t\/(.+)$/), t = m && byId(m[1]);
    document.body.classList.remove('open');
    if (t && visible(t)) { tool(t); }
    else if (h === '#activity') { activity(); }
    else if (h === '#settings') { settings(); }
    else { home(); }
    sidebar();
  }

  q.addEventListener('input', sidebar);
  q.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') { return; }
    var first = WS.all.filter(function (t) { return visible(t) && matches(t, q.value.trim().toLowerCase()); })[0];
    if (first) { location.hash = '#t/' + first.id; }
  });
  document.getElementById('menu').addEventListener('click', function () { document.body.classList.toggle('open'); });
  window.addEventListener('hashchange', route);

  var net = document.getElementById('wsnet');
  function status() { net.textContent = navigator.onLine ? 'Online' : 'Offline'; net.className = 'wsstate ' + (navigator.onLine ? 'on' : 'off'); }
  window.addEventListener('online', status); window.addEventListener('offline', status); status();
  route();
})();
