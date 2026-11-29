(function () {
  function $(id) { return document.getElementById(id); }
  function save(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function qrModel() {
    var q = qrcode(0, $('qc').value); q.addData($('qt').value, 'Byte'); q.make(); return q;
  }
  function qrPdf(q) {
    var n = q.getModuleCount(), quiet = 4, total = n + 2 * quiet, size = 500, unit = size / total, ops = ['0 g'];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (q.isDark(r, c)) {
          ops.push(((c + quiet) * unit).toFixed(3) + ' ' + ((total - r - quiet - 1) * unit).toFixed(3) + ' ' + unit.toFixed(3) + ' ' + unit.toFixed(3) + ' re');
        }
      }
    }
    ops.push('f');
    var content = ops.join('\n');
    var objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + size + ' ' + size + '] /Contents 4 0 R >>',
      '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'];
    var out = '%PDF-1.4\n', offsets = [];
    objs.forEach(function (o, i) { offsets.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    offsets.forEach(function (o) { out += ('0000000000' + o).slice(-10) + ' 00000 n \n'; });
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
    return new Blob([out], {type: 'application/pdf'});
  }
  function qrPng(q) {
    var n = q.getModuleCount(), cell = 10, quiet = 4, side = (n + 2 * quiet) * cell, cv = document.createElement('canvas');
    cv.width = cv.height = side; var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, side, side); g.fillStyle = '#000';
    for (var r = 0; r < n; r++) { for (var c = 0; c < n; c++) { if (q.isDark(r, c)) { g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell); } } }
    return new Promise(function (res) { cv.toBlob(res, 'image/png'); });
  }
  function preview() {
    $('qmsg').textContent = '';
    try { $('qprev').innerHTML = qrModel().createSvgTag({cellSize: 6, margin: 4, scalable: true}); } catch (e) { $('qprev').textContent = ''; $('qmsg').textContent = 'That text is too long for a QR code.'; }
  }
  ['qt', 'qc'].forEach(function (id) { $(id).addEventListener('input', preview); });
  $('qpdf').addEventListener('click', function () { try { save(qrPdf(qrModel()), 'qr-code.pdf'); } catch (e) { $('qmsg').textContent = 'That text is too long for a QR code.'; } });
  $('qpng').addEventListener('click', function () { try { qrPng(qrModel()).then(function (b) { save(b, 'qr-code.png'); }); } catch (e) { $('qmsg').textContent = 'That text is too long for a QR code.'; } });
  preview();

  function pick(chars) {
    var limit = Math.floor(256 / chars.length) * chars.length, b = new Uint8Array(1);
    do { crypto.getRandomValues(b); } while (b[0] >= limit);
    return chars[b[0] % chars.length];
  }
  function generate() {
    var sets = ['abcdefghijklmnopqrstuvwxyz'];
    if ($('pu').checked) { sets.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ'); }
    if ($('pn').checked) { sets.push('0123456789'); }
    if ($('ps').checked) { sets.push('!@#$%^&*()-_=+[]{};:,.?'); }
    var all = sets.join(''), len = Number($('pl').value), out = sets.map(pick);
    while (out.length < len) { out.push(pick(all)); }
    for (var i = out.length - 1; i > 0; i--) { var j = Math.floor(randomUnit() * (i + 1)); var t = out[i]; out[i] = out[j]; out[j] = t; }
    $('pout').value = out.slice(0, len).join('');
  }
  function randomUnit() { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; }
  $('pl').addEventListener('input', function () { $('plv').textContent = $('pl').value; generate(); });
  ['pu', 'pn', 'ps'].forEach(function (id) { $(id).addEventListener('change', generate); });
  $('pgen').addEventListener('click', generate);
  $('pcopy').addEventListener('click', function () { if (navigator.clipboard) { navigator.clipboard.writeText($('pout').value); } });
  generate();

  $('wgo').addEventListener('click', function () {
    var msg = $('wmsg'), url = $('wu').value.trim(); msg.textContent = '';
    if (!/^https?:\/\//i.test(url)) { msg.textContent = 'Enter an address starting with http:// or https://'; return; }
    var form = new FormData(); form.append('urlInput', url);
    msg.textContent = 'Converting…';
    fetch('/api/v1/convert/url/pdf', {method: 'POST', body: form, credentials: 'same-origin'}).then(function (r) {
      if (r.status === 401) { window.kagazSession.expired(); return null; }
      if (!r.ok) { return r.text().then(function (t) { throw new Error(t.slice(0, 200) || ('Failed (' + r.status + ')')); }); }
      return r.blob();
    }).then(function (b) { if (b) { msg.textContent = ''; save(b, 'webpage.pdf'); } }).catch(function (e) { msg.textContent = 'Could not convert: ' + e.message; });
  });
})();
