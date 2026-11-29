(function () {
  function $(id) { return document.getElementById(id); }
  function save(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function load(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () { URL.revokeObjectURL(url); res(img); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error(file.name + ' could not be read by this browser')); };
      img.src = url;
    });
  }
  function toBlob(canvas, type, quality) {
    return new Promise(function (res) { canvas.toBlob(res, type, quality); });
  }
  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function draw(img, longest, flatten) {
    var w = img.naturalWidth || img.width || 800, h = img.naturalHeight || img.height || 800, k = longest > 0 ? Math.min(1, longest / Math.max(w, h)) : 1;
    var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    var g = cv.getContext('2d'); if (flatten) { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); }
    g.drawImage(img, 0, 0, cv.width, cv.height); return cv;
  }

  $('cq').addEventListener('input', function () { $('cqv').textContent = $('cq').value; });
  $('cgo').addEventListener('click', function () {
    var files = Array.prototype.slice.call($('cf').files), type = $('cfmt').value, ext = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'}[type];
    $('cmsg').textContent = ''; $('cres').textContent = '';
    if (!files.length) { $('cmsg').textContent = 'Choose at least one image.'; return; }
    files.reduce(function (chain, f) {
      return chain.then(function () {
        return load(f).then(function (img) { return toBlob(draw(img, Number($('cw').value) || 0, type === 'image/jpeg'), type, Number($('cq').value) / 100); }).then(function (b) {
          if (!b) { throw new Error('This browser cannot write ' + ext.toUpperCase()); }
          save(b, f.name.replace(/\.[^.]+$/, '') + '.' + ext);
          $('cres').appendChild(document.createTextNode(f.name + ': ' + size(f.size) + ' → ' + size(b.size) + '. '));
        });
      });
    }, Promise.resolve()).catch(function (e) { $('cmsg').textContent = e.message; });
  });

  function pdfFromJpegs(pages) {
    var enc = new TextEncoder(), parts = [], len = 0, offsets = [];
    function add(x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; }
    function obj(n, body) { offsets[n] = len; add(n + ' 0 obj\n'); add(body); add('\nendobj\n'); }
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    var kids = pages.map(function (_, i) { return (3 + i * 3) + ' 0 R'; }).join(' ');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>');
    pages.forEach(function (p, i) {
      var base = 3 + i * 3, maxW = 595, maxH = 842, k = Math.min(maxW / p.w, maxH / p.h), w = p.w * k, h = p.h * k;
      obj(base, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w.toFixed(2) + ' ' + h.toFixed(2) + '] /Resources << /XObject << /Im0 ' + (base + 1) + ' 0 R >> >> /Contents ' + (base + 2) + ' 0 R >>');
      offsets[base + 1] = len; add((base + 1) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.bytes.length + ' >>\nstream\n'); add(p.bytes); add('\nendstream\nendobj\n');
      var c = 'q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' 0 0 cm /Im0 Do Q';
      obj(base + 2, '<< /Length ' + c.length + ' >>\nstream\n' + c + '\nendstream');
    });
    var count = 3 + pages.length * 3, xref = len;
    add('xref\n0 ' + count + '\n0000000000 65535 f \n');
    for (var n = 1; n < count; n++) { add(('0000000000' + offsets[n]).slice(-10) + ' 00000 n \n'); }
    add('trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, {type: 'application/pdf'});
  }
  function canvasToPage(cv) {
    return toBlob(cv, 'image/jpeg', 0.85).then(function (b) { return b.arrayBuffer(); }).then(function (buf) { return {bytes: new Uint8Array(buf), w: cv.width, h: cv.height}; });
  }

  var pages = [], stream = null;
  function thumbs() {
    var t = $('pthumbs'); t.textContent = pages.length ? pages.length + ' page' + (pages.length > 1 ? 's' : '') + ' ready.' : 'No pages yet.';
  }
  $('pf').addEventListener('change', function () {
    Array.prototype.slice.call($('pf').files).reduce(function (chain, f) {
      return chain.then(function () { return load(f).then(function (img) { return canvasToPage(draw(img, 2400, true)); }).then(function (p) { pages.push(p); thumbs(); }); });
    }, Promise.resolve()).catch(function (e) { $('pmsg').textContent = e.message; });
    $('pf').value = '';
  });
  $('camon').addEventListener('click', function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('pmsg').textContent = 'This browser cannot open the camera here; pick photos instead.'; return; }
    navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}}).then(function (s) {
      stream = s; $('cam').srcObject = s; $('cam').hidden = false; $('snap').hidden = false; $('camoff').hidden = false; $('camon').hidden = true;
    }).catch(function () { $('pmsg').textContent = 'The camera is not available or permission was refused.'; });
  });
  function stop() {
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    $('cam').hidden = true; $('snap').hidden = true; $('camoff').hidden = true; $('camon').hidden = false;
  }
  $('camoff').addEventListener('click', stop);
  $('snap').addEventListener('click', function () {
    var v = $('cam'); if (!v.videoWidth) { return; }
    canvasToPage(draw(v, 2400, true)).then(function (p) { pages.push(p); thumbs(); });
  });
  $('ppdf').addEventListener('click', function () {
    if (!pages.length) { $('pmsg').textContent = 'Add at least one page.'; return; }
    $('pmsg').textContent = ''; save(pdfFromJpegs(pages), 'photos.pdf');
  });
  $('pclear').addEventListener('click', function () { pages = []; thumbs(); });
  window.addEventListener('pagehide', stop);

  function collage() {
    var files = Array.prototype.slice.call($('gf').files);
    if (!files.length) { return Promise.reject(new Error('Choose at least one photo.')); }
    return Promise.all(files.map(load)).then(function (imgs) {
      var cols = Math.min(Number($('gc').value), imgs.length), rows = Math.ceil(imgs.length / cols), gap = Number($('gg').value) || 0, cell = 600;
      var cv = document.createElement('canvas'); cv.width = cols * cell + (cols + 1) * gap; cv.height = rows * cell + (rows + 1) * gap;
      var g = cv.getContext('2d'); g.fillStyle = $('gb').value; g.fillRect(0, 0, cv.width, cv.height);
      imgs.forEach(function (img, i) {
        var x = gap + (i % cols) * (cell + gap), y = gap + Math.floor(i / cols) * (cell + gap);
        var w = img.naturalWidth || cell, h = img.naturalHeight || cell, k = Math.max(cell / w, cell / h);
        g.save(); g.beginPath(); g.rect(x, y, cell, cell); g.clip();
        g.drawImage(img, x + (cell - w * k) / 2, y + (cell - h * k) / 2, w * k, h * k); g.restore();
      });
      return cv;
    });
  }
  $('ggo').addEventListener('click', function () {
    $('gmsg').textContent = '';
    collage().then(function (cv) { return toBlob(cv, 'image/png'); }).then(function (b) { save(b, 'collage.png'); }).catch(function (e) { $('gmsg').textContent = e.message; });
  });
  $('ggp').addEventListener('click', function () {
    $('gmsg').textContent = '';
    collage().then(canvasToPage).then(function (p) { save(pdfFromJpegs([p]), 'collage.pdf'); }).catch(function (e) { $('gmsg').textContent = e.message; });
  });
})();
