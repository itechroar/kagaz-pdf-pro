(function () {
  var CATS = window.KAGAZ_TOOLS, LINKS = !!window.KAGAZ_TOOL_LINKS;
  var PAGES = {'Image tools': '/images.html', 'Utilities': '/utilities.html', 'Create documents': '/documents.html', 'PDF checks': '/pdf-checks.html', 'Convert files': '/converters.html', 'Convert files (basic)': '/converters.html', 'E-invoices': '/einvoice.html'};
  var LABEL = {a: 'Available', c: 'Via Convert', p: 'Not yet'};
  var root = document.getElementById('cats'), q = document.getElementById('q'), count = document.getElementById('count');
  function render() {
    var term = q.value.trim().toLowerCase(), shown = 0;
    root.textContent = '';
    CATS.forEach(function (cat) {
      var items = cat[1].filter(function (it) { return !term || (it[0] + ' ' + (it[2] || '') + ' ' + cat[0]).toLowerCase().indexOf(term) !== -1; });
      if (!items.length) { return; }
      var sec = document.createElement('section'), h = document.createElement('h2'), ul = document.createElement('ul');
      h.textContent = cat[0]; ul.className = 'tools';
      items.forEach(function (it) {
        var li = document.createElement('li'), tag = document.createElement('em');
        var label = it[0] + (it[2] ? ' (' + it[2] + ')' : '');
        var name;
        if (LINKS && it[3]) { name = document.createElement('a'); name.href = '/' + it[3]; } else if (LINKS && PAGES[it[2]]) { name = document.createElement('a'); name.href = PAGES[it[2]]; } else { name = document.createElement('span'); }
        name.textContent = label;
        tag.textContent = LABEL[it[1]]; tag.className = 's-' + it[1];
        li.appendChild(name); li.appendChild(tag); ul.appendChild(li); shown++;
      });
      sec.appendChild(h); sec.appendChild(ul); root.appendChild(sec);
    });
    count.textContent = shown + ' tools' + (term ? ' match' : '');
  }
  q.addEventListener('input', render); render();
})();
