(function () {
  var E = KagazEInvoice;
  function $(id) { return document.getElementById(id); }
  function save(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function bytesOf(file) { return file.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function safe(n) { return String(n).replace(/[^A-Za-z0-9._-]+/g, '_'); }

  $('id').value = new Date().toISOString().slice(0, 10);

  function addRow(r) {
    r = r || {};
    var row = document.createElement('div');
    row.innerHTML = '<input class="ln" placeholder="Description" aria-label="Description"> <input class="lq" type="number" min="0" step="any" value="1" aria-label="Quantity" style="width:5em"> ' +
      '<input class="lp" type="number" min="0" step="0.01" placeholder="Price" aria-label="Unit price" style="width:7em"> <input class="lv" type="number" min="0" max="100" step="0.01" value="19" aria-label="VAT %" style="width:5em"> <button type="button" class="sec rm">Remove</button>';
    row.querySelector('.ln').value = r.name || '';
    row.querySelector('.rm').addEventListener('click', function () { if ($('rows').children.length > 1) { row.remove(); } });
    $('rows').appendChild(row);
  }
  addRow(); $('add').addEventListener('click', function () { addRow(); });

  function party(prefix) {
    return {name: $(prefix + 'n').value.trim(), street: $(prefix + 's').value.trim(), postcode: $(prefix + 'z').value.trim(), city: $(prefix + 'c').value.trim(),
      country: $(prefix + 'k').value.trim().toUpperCase(), vatId: prefix === 's' ? $('sv').value.trim() : ''};
  }
  function formInvoice() {
    return {
      number: $('in').value.trim(), issueDate: $('id').value, dueDate: $('idu').value, currency: $('ic').value.trim().toUpperCase(), iban: $('ib').value.trim(), note: $('io').value.trim(),
      seller: party('s'), buyer: party('b'),
      lines: Array.prototype.map.call($('rows').children, function (row) {
        var p = row.querySelector('.lp').value, v = row.querySelector('.lv').value;
        return {name: row.querySelector('.ln').value.trim(), qty: Number(row.querySelector('.lq').value), unit: 'C62', price: p === '' ? null : Number(p), vatRate: v === '' ? 0 : Number(v)};
      })
    };
  }
  function run(msgId, work) {
    var msg = $(msgId); msg.textContent = 'Working…';
    Promise.resolve().then(work).then(function () { msg.textContent = ''; }).catch(function (e) { msg.textContent = (e && e.message) || String(e); });
  }

  $('cxml').addEventListener('click', function () {
    run('cmsg', function () { var inv = formInvoice(); save(new Blob([E.buildXml(inv)], {type: 'application/xml'}), safe(inv.number) + '.xml'); });
  });
  function fetchBytes(path) {
    return fetch(path).then(function (r) { if (!r.ok) { throw new Error('Could not load font ' + path); } return r.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); });
  }
  function loadFonts() {
    return Promise.all([fetchBytes('kagaz-auth/vendor/DejaVuSans.ttf'), fetchBytes('kagaz-auth/vendor/DejaVuSans-Bold.ttf')]).then(function (f) { return {regular: f[0], bold: f[1]}; });
  }
  $('cgo').addEventListener('click', function () {
    run('cmsg', function () {
      var inv = formInvoice(), xml = E.buildXml(inv), own = document.querySelector('input[name=base]:checked').value === 'own';
      var made;
      if (own) {
        if (!$('own').files.length) { throw new Error('Choose your invoice PDF, or switch to "Create a PDF invoice for me".'); }
        made = bytesOf($('own').files[0]).then(function (pdf) { return E.attachXml(pdf, xml); });
      } else { made = loadFonts().then(function (fonts) { return E.createHybrid(xml, fonts); }); }
      return made.then(function (out) {
        save(new Blob([out], {type: 'application/pdf'}), safe(inv.number) + '_e-invoice.pdf');
      });
    });
  });

  function xmlOf(file) {
    return bytesOf(file).then(function (b) {
      if (/\.pdf$/i.test(file.name) || (b[0] === 0x25 && b[1] === 0x50)) {
        return E.extractXml(b).then(function (x) { if (x === null) { throw new Error('No XML invoice is embedded in this PDF.'); } return x; });
      }
      return new TextDecoder('utf-8').decode(b);
    });
  }
  $('xgo').addEventListener('click', function () {
    run('xmsg', function () {
      if (!$('xf').files.length) { throw new Error('Choose a file first.'); }
      var f = $('xf').files[0];
      return xmlOf(f).then(function (x) { return E.renderPdf(E.parseInvoice(x)); }).then(function (pdf) { save(new Blob([pdf], {type: 'application/pdf'}), f.name.replace(/\.[^.]+$/, '') + '.pdf'); });
    });
  });
  $('vgo').addEventListener('click', function () {
    var list = $('vlist'); list.textContent = '';
    run('vmsg', function () {
      if (!$('vf').files.length) { throw new Error('Choose a file first.'); }
      return xmlOf($('vf').files[0]).then(function (x) {
        var inv = E.parseInvoice(x), findings = E.validate(inv);
        $('vmsg').textContent = '';
        var head = document.createElement('li'); head.textContent = inv.syntax + ' invoice ' + (inv.number || '(no number)') + ': ' + (findings.length ? findings.length + ' problem(s) found.' : 'no problems found in the checked EN 16931 core rules.');
        list.appendChild(head);
        findings.forEach(function (f) { var li = document.createElement('li'); li.textContent = f.rule + ': ' + f.message; list.appendChild(li); });
      });
    });
  });
  if ($('vofficial')) { $('vofficial').addEventListener('click', function () {
    var list = $('vlist'); list.textContent = '';
    run('vmsg', function () {
      if (!$('vf').files.length) { throw new Error('Choose a file first.'); }
      return xmlOf($('vf').files[0]).then(function (x) {
        var form = new FormData(); form.append('fileInput', new Blob([x], {type: 'application/xml'}), 'invoice.xml');
        $('vmsg').textContent = 'Checking on the server…';
        return fetch('/api/v1/misc/validate-einvoice', {method: 'POST', body: form, credentials: 'same-origin'});
      }).then(function (r) {
        if (r.status === 401) { window.kagazSession.expired(); return null; }
        return r.text().then(function (t) {
          var j; try { j = JSON.parse(t); } catch (e) { j = null; }
          if (!r.ok || !j) { throw new Error((j && (j.message || j.detail)) || t.slice(0, 300) || ('Failed (' + r.status + ')')); }
          return j;
        });
      }).then(function (j) {
        if (!j) { return; }
        $('vmsg').textContent = '';
        var head = document.createElement('li');
        head.textContent = 'Official EN 16931 rules: ' + (j.valid ? 'no fatal problems.' : j.errors.length + ' rule(s) failed.') + (j.warnings.length ? ' ' + j.warnings.length + ' warning(s).' : '') + ' XRechnung and Factur-X profile rules are not part of this check.';
        list.appendChild(head);
        j.errors.concat(j.warnings).forEach(function (f) { var li = document.createElement('li'); li.textContent = f.id + ' (' + f.flag + '): ' + f.message; list.appendChild(li); });
      });
    });
  }); }
})();
