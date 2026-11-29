(function () {
  function $(id) { return document.getElementById(id); }
  function save(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  var meter = document.createElement('canvas').getContext('2d');
  function width(str, size, bold) { meter.font = (bold ? 'bold ' : '') + size + 'px Helvetica, Arial, sans-serif'; return meter.measureText(str).width; }
  function latin(s) { return String(s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF\n\r]/g, '?'); }
  function esc(s) {
    return latin(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[\x80-\xFF]/g, function (c) { return '\\' + ('00' + c.charCodeAt(0).toString(8)).slice(-3); });
  }
  function wrap(text, size, maxW, bold) {
    var out = [];
    latin(text).split(/\r?\n/).forEach(function (para) {
      var line = '';
      para.split(/\s+/).forEach(function (w) {
        var t = line ? line + ' ' + w : w;
        if (line && width(t, size, bold) > maxW) { out.push(line); line = w; } else { line = t; }
      });
      out.push(line);
    });
    return out;
  }

  // Page builder: A4 portrait, origin top-left in the API, flipped for PDF.
  function Doc(w, h) { this.w = w || 595; this.h = h || 842; this.pages = []; this.newPage(); }
  Doc.prototype.newPage = function () { this.ops = []; this.pages.push(this.ops); this.y = 56; };
  Doc.prototype.text = function (x, y, size, str, bold, rgb) {
    var c = rgb || [0, 0, 0];
    this.ops.push(c.join(' ') + ' rg BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + x.toFixed(2) + ' ' + (this.h - y).toFixed(2) + ' Td (' + esc(str) + ') Tj ET');
  };
  Doc.prototype.rect = function (x, y, w, h, rgb) { this.ops.push(rgb.join(' ') + ' rg ' + x.toFixed(2) + ' ' + (this.h - y - h).toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re f'); };
  Doc.prototype.rule = function (y) { this.rect(56, y, this.w - 112, 0.7, [0.75, 0.75, 0.75]); };
  Doc.prototype.paragraph = function (str, size, bold, rgb) {
    var self = this, lh = size * 1.4;
    wrap(str, size, this.w - 112, bold).forEach(function (l) {
      if (self.y + lh > self.h - 56) { self.newPage(); }
      self.text(56, self.y + size, size, l, bold, rgb); self.y += lh;
    });
  };
  Doc.prototype.gap = function (n) { this.y += n; };
  Doc.prototype.blob = function () {
    var self = this, out = '%PDF-1.4\n', off = [], n = this.pages.length;
    function obj(i, body) { off[i] = out.length; out += i + ' 0 obj\n' + body + '\nendobj\n'; }
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + this.pages.map(function (_, i) { return (5 + i * 2) + ' 0 R'; }).join(' ') + '] /Count ' + n + ' >>');
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.pages.forEach(function (ops, i) {
      var c = ops.join('\n');
      obj(5 + i * 2, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + self.w + ' ' + self.h + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>');
      obj(6 + i * 2, '<< /Length ' + c.length + ' >>\nstream\n' + c + '\nendstream');
    });
    var count = 5 + n * 2, x = out.length;
    out += 'xref\n0 ' + count + '\n0000000000 65535 f \n';
    for (var i = 1; i < count; i++) { out += ('0000000000' + off[i]).slice(-10) + ' 00000 n \n'; }
    out += 'trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
    var bytes = new Uint8Array(out.length);
    for (var k = 0; k < out.length; k++) { bytes[k] = out.charCodeAt(k) & 255; }
    return new Blob([bytes], {type: 'application/pdf'});
  };
  function hex(h) { return [1, 3, 5].map(function (i) { return (parseInt(h.substr(i, 2), 16) / 255).toFixed(3) * 1; }); }

  $('wgo').addEventListener('click', function () {
    var d = new Doc(); if ($('wt').value) { d.paragraph($('wt').value, 22, true); d.gap(10); }
    d.paragraph($('wb').value, 12, false); save(d.blob(), 'document.pdf');
  });

  var rows = $('irows');
  function addRow(desc, qty, price) {
    var r = document.createElement('div');
    r.innerHTML = '<input class="d" placeholder="Description" style="width:50%"> <input class="q" type="number" min="0" step="any" value="1" style="width:18%" aria-label="Quantity"> <input class="p" type="number" min="0" step="any" value="0" style="width:25%" aria-label="Unit price">';
    r.querySelector('.d').value = desc || ''; r.querySelector('.q').value = qty || 1; r.querySelector('.p').value = price || 0; rows.appendChild(r);
  }
  addRow('Service', 1, 100); $('iadd').addEventListener('click', function () { addRow(); });
  $('id').value = new Date().toISOString().slice(0, 10);
  $('igo').addEventListener('click', function () {
    var cur = $('ic').value, d = new Doc(), sub = 0, lines = [];
    Array.prototype.forEach.call(rows.children, function (r) {
      var q = Number(r.querySelector('.q').value) || 0, p = Number(r.querySelector('.p').value) || 0;
      if (r.querySelector('.d').value || q * p) { lines.push([r.querySelector('.d').value, q, p]); sub += q * p; }
    });
    var tax = sub * (Number($('it').value) || 0) / 100;
    function money(v) { return cur + v.toFixed(2); }
    d.text(56, 70, 26, 'INVOICE', true); d.text(400, 62, 10, 'No. ' + $('in').value, true); d.text(400, 76, 10, 'Date ' + $('id').value);
    d.y = 110; d.paragraph($('iy').value, 10, false); d.gap(8); d.text(56, d.y + 10, 9, 'BILL TO', true, [0.4, 0.4, 0.4]); d.y += 16; d.paragraph($('ib').value, 10, false); d.gap(14);
    d.rect(56, d.y, d.w - 112, 20, [0.93, 0.94, 0.96]); d.text(62, d.y + 14, 10, 'Description', true); d.text(340, d.y + 14, 10, 'Qty', true); d.text(400, d.y + 14, 10, 'Unit price', true); d.text(490, d.y + 14, 10, 'Amount', true); d.y += 28;
    lines.forEach(function (l) {
      if (d.y > d.h - 150) { d.newPage(); }
      var parts = wrap(l[0], 10, 260, false); d.text(62, d.y + 10, 10, parts[0] || ''); d.text(340, d.y + 10, 10, String(l[1])); d.text(400, d.y + 10, 10, money(l[2])); d.text(490, d.y + 10, 10, money(l[1] * l[2]));
      for (var i = 1; i < parts.length; i++) { d.y += 13; d.text(62, d.y + 10, 10, parts[i]); }
      d.y += 20;
    });
    d.rule(d.y); d.y += 10;
    [['Subtotal', sub, false], ['Tax (' + (Number($('it').value) || 0) + '%)', tax, false], ['Total', sub + tax, true]].forEach(function (t) {
      d.text(400, d.y + 11, t[2] ? 12 : 10, t[0], t[2]); d.text(490, d.y + 11, t[2] ? 12 : 10, money(t[1]), t[2]); d.y += 18;
    });
    d.gap(14); d.paragraph($('ino').value, 10, false); save(d.blob(), 'invoice-' + $('in').value.replace(/[^\w-]/g, '') + '.pdf');
  });

  $('jgo').addEventListener('click', function () {
    var d = new Doc(); d.paragraph($('jn').value || 'Your name', 24, true); d.paragraph($('jc').value, 10, false, [0.35, 0.35, 0.35]); d.gap(6);
    function section(title, body, bullets) {
      if (!body.trim()) { return; }
      d.gap(8); d.paragraph(title.toUpperCase(), 11, true, [0.11, 0.31, 0.85]); d.rule(d.y); d.gap(6);
      if (bullets) { body.split(/\r?\n/).filter(Boolean).forEach(function (l) { d.paragraph('- ' + l, 10.5, false); }); } else { d.paragraph(body, 10.5, false); }
    }
    section('Profile', $('js').value); section('Experience', $('je').value, true); section('Education', $('jd').value, true); section('Skills', $('jk').value);
    save(d.blob(), 'cv.pdf');
  });

  function card() {
    var cv = document.createElement('canvas'); cv.width = 1500; cv.height = 1050; var g = cv.getContext('2d');
    g.fillStyle = $('kb').value; g.fillRect(0, 0, 1500, 1050); g.fillStyle = $('kf').value; g.textAlign = 'center'; g.strokeStyle = $('kf').value; g.lineWidth = 6; g.strokeRect(50, 50, 1400, 950);
    var size = 110; g.font = 'bold ' + size + 'px Georgia, serif'; var words = $('kt').value.split(/\s+/), lines = [], line = '';
    words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (line && g.measureText(t).width > 1200) { lines.push(line); line = w; } else { line = t; } }); lines.push(line);
    var top = 525 - (lines.length - 1) * 70; lines.forEach(function (l, i) { g.fillText(l, 750, top + i * 140); });
    if ($('ks').value) { g.font = 'italic 56px Georgia, serif'; g.fillText($('ks').value, 750, 900); }
    return cv;
  }
  $('kpn').addEventListener('click', function () { card().toBlob(function (b) { save(b, 'card.png'); }); });
  $('kgo').addEventListener('click', function () {
    card().toBlob(function (jb) {
      jb.arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf), w = 842, h = 595, enc = new TextEncoder(), parts = [], len = 0, off = [];
        function add(x) { var a = typeof x === 'string' ? enc.encode(x) : x; parts.push(a); len += a.length; }
        function obj(i, body) { off[i] = len; add(i + ' 0 obj\n' + body + '\nendobj\n'); }
        add('%PDF-1.4\n'); obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
        obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h + '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
        off[4] = len; add('4 0 obj\n<< /Type /XObject /Subtype /Image /Width 1500 /Height 1050 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bytes.length + ' >>\nstream\n'); add(bytes); add('\nendstream\nendobj\n');
        var c = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /Im0 Do Q'; obj(5, '<< /Length ' + c.length + ' >>\nstream\n' + c + '\nendstream');
        var x = len; add('xref\n0 6\n0000000000 65535 f \n'); for (var i = 1; i < 6; i++) { add(('0000000000' + off[i]).slice(-10) + ' 00000 n \n'); }
        add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n'); save(new Blob(parts, {type: 'application/pdf'}), 'card.pdf');
      });
    }, 'image/jpeg', 0.92);
  });
})();
