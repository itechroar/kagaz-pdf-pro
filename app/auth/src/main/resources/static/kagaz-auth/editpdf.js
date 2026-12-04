(function () {
  var T = window.KagazPdfTools, R = window.KagazPdfRaster, PDFLib = window.PDFLib;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'kagaz-auth/vendor/pdf.worker.min.js';
  var SCALE = 1.4;
  var $ = function (id) { return document.getElementById(id); };
  var pdfCanvas = $('pdf'), ov = $('ov'), inline = $('inline'), msg = $('msg');
  var src = null, doc = null, pageIndex = 0, tool = 'text', anns = [], drawing = null, pageSizes = [];

  function say(t) { msg.textContent = t || ''; }
  function colorOf() { return $('color').value; }
  function sizeOf() { return Math.max(6, Number($('size').value) || 18); }
  function hex(c) { return [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255]; }

  function point(e) { var r = ov.getBoundingClientRect(); return {x: (e.clientX - r.left) * (ov.width / r.width) / SCALE, y: (e.clientY - r.top) * (ov.height / r.height) / SCALE}; }

  function measure(a, ctx) {
    ctx.font = a.size * SCALE + 'px sans-serif';
    return {w: ctx.measureText(a.text).width / SCALE, h: a.size * 1.2};
  }

  function paint() {
    var ctx = ov.getContext('2d');
    ctx.clearRect(0, 0, ov.width, ov.height);
    anns.concat(drawing ? [drawing] : []).filter(function (a) { return a.page === pageIndex; }).forEach(function (a) {
      ctx.save();
      if (a.type === 'text') { ctx.fillStyle = a.color; ctx.font = a.size * SCALE + 'px sans-serif'; ctx.textBaseline = 'top'; ctx.fillText(a.text, a.x * SCALE, a.y * SCALE); }
      else if (a.type === 'highlight') { ctx.globalAlpha = 0.4; ctx.fillStyle = '#ffeb3b'; ctx.fillRect(a.x * SCALE, a.y * SCALE, a.w * SCALE, a.h * SCALE); }
      else if (a.type === 'box') { ctx.fillStyle = a.color; ctx.fillRect(a.x * SCALE, a.y * SCALE, a.w * SCALE, a.h * SCALE); }
      else if (a.type === 'draw') { ctx.strokeStyle = a.color; ctx.lineWidth = a.size * SCALE / 6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); a.points.forEach(function (p, i) { if (i) { ctx.lineTo(p[0] * SCALE, p[1] * SCALE); } else { ctx.moveTo(p[0] * SCALE, p[1] * SCALE); } }); ctx.stroke(); }
      else if (a.type === 'image') { ctx.drawImage(a.img, a.x * SCALE, a.y * SCALE, a.w * SCALE, a.h * SCALE); }
      ctx.restore();
    });
  }

  function showPage() {
    return doc.getPage(pageIndex + 1).then(function (page) {
      var vp = page.getViewport({scale: SCALE});
      pdfCanvas.width = ov.width = Math.ceil(vp.width); pdfCanvas.height = ov.height = Math.ceil(vp.height);
      $('pageno').textContent = 'Page ' + (pageIndex + 1) + ' of ' + doc.numPages;
      return page.render({canvasContext: pdfCanvas.getContext('2d'), viewport: vp}).promise.then(paint);
    });
  }

  function bounds(a) {
    if (a.type === 'text') { var m = measure(a, ov.getContext('2d')); return {x: a.x, y: a.y, w: m.w, h: m.h}; }
    if (a.type === 'draw') {
      var xs = a.points.map(function (p) { return p[0]; }), ys = a.points.map(function (p) { return p[1]; });
      return {x: Math.min.apply(null, xs), y: Math.min.apply(null, ys), w: Math.max.apply(null, xs) - Math.min.apply(null, xs), h: Math.max.apply(null, ys) - Math.min.apply(null, ys)};
    }
    return a;
  }

  function commitText(x, y) {
    var text = inline.value.trim(); inline.hidden = true; inline.value = '';
    if (text) { anns.push({page: pageIndex, type: 'text', text: text, x: x, y: y, size: sizeOf(), color: colorOf()}); paint(); }
  }

  function askText(p) {
    inline.hidden = false; inline.style.left = p.x * SCALE + 'px'; inline.style.top = p.y * SCALE + 'px'; inline.style.fontSize = sizeOf() * SCALE + 'px';
    inline.value = ''; inline.focus();
    inline.onkeydown = function (e) { if (e.key === 'Enter') { commitText(p.x, p.y); } else if (e.key === 'Escape') { inline.hidden = true; } };
    inline.onblur = function () { if (!inline.hidden) { commitText(p.x, p.y); } };
  }

  function placeImage(p) {
    var f = $('pic').files[0]; if (!f) { $('pic').click(); return; }
    var img = new Image(); img.onload = function () {
      var w = Math.min(200, img.width), h = w * img.height / img.width;
      anns.push({page: pageIndex, type: 'image', img: img, file: f, x: p.x, y: p.y, w: w, h: h}); paint();
    };
    img.src = URL.createObjectURL(f);
  }

  ov.addEventListener('pointerdown', function (e) {
    if (!doc) { return; }
    var p = point(e);
    if (tool === 'text') { askText(p); e.preventDefault(); return; }
    if (tool === 'image') { placeImage(p); return; }
    if (tool === 'erase') {
      for (var i = anns.length - 1; i >= 0; i--) {
        var a = anns[i], b = bounds(a);
        if (a.page === pageIndex && p.x >= b.x - 4 && p.x <= b.x + b.w + 4 && p.y >= b.y - 4 && p.y <= b.y + b.h + 4) { anns.splice(i, 1); paint(); return; }
      }
      return;
    }
    ov.setPointerCapture(e.pointerId);
    drawing = tool === 'draw' ? {page: pageIndex, type: 'draw', color: colorOf(), size: sizeOf(), points: [[p.x, p.y]]} : {page: pageIndex, type: tool, color: colorOf(), x: p.x, y: p.y, w: 0, h: 0, ox: p.x, oy: p.y};
  });
  ov.addEventListener('pointermove', function (e) {
    if (!drawing) { return; }
    var p = point(e);
    if (drawing.type === 'draw') { drawing.points.push([p.x, p.y]); }
    else { drawing.x = Math.min(p.x, drawing.ox); drawing.y = Math.min(p.y, drawing.oy); drawing.w = Math.abs(p.x - drawing.ox); drawing.h = Math.abs(p.y - drawing.oy); }
    paint();
  });
  function finish() {
    if (!drawing) { return; }
    var a = drawing; drawing = null;
    if (a.type === 'draw' ? a.points.length > 1 : a.w > 2 && a.h > 2) { anns.push(a); }
    paint();
  }
  ov.addEventListener('pointerup', finish); ov.addEventListener('pointercancel', finish);

  Array.prototype.forEach.call(document.querySelectorAll('[data-tool]'), function (b) {
    b.addEventListener('click', function () {
      tool = b.getAttribute('data-tool');
      Array.prototype.forEach.call(document.querySelectorAll('[data-tool]'), function (o) { o.classList.toggle('sec', o !== b); });
      ov.style.cursor = tool === 'erase' ? 'pointer' : 'crosshair';
      if (tool === 'image' && !$('pic').files[0]) { $('pic').click(); }
      say(tool === 'text' ? 'Click on the page where the text should go, type, then press Enter.' : tool === 'image' ? 'Click on the page where the picture should go.' : tool === 'erase' ? 'Click an item to remove it.' : 'Drag on the page.');
    });
  });
  $('pic').addEventListener('change', function () { $('pic').value && say('Click on the page where the picture should go.'); });
  $('undo').addEventListener('click', function () { anns.pop(); paint(); });
  $('prev').addEventListener('click', function () { if (pageIndex > 0) { pageIndex--; showPage(); } });
  $('next').addEventListener('click', function () { if (doc && pageIndex < doc.numPages - 1) { pageIndex++; showPage(); } });

  $('file').addEventListener('change', function () {
    var f = this.files[0]; if (!f) { return; }
    f.arrayBuffer().then(function (b) {
      src = {name: f.name, bytes: new Uint8Array(b)};
      return R.open(src.bytes);
    }).then(function (d) { doc = d; anns = []; pageIndex = 0; $('ed').hidden = false; say('Pick a tool, then click or drag on the page.'); return showPage(); })
      .catch(function (e) { say(e.userMessage ? e.message : 'This file could not be opened.'); });
  });

  function download(name, bytes) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'})); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  function fontBytes() { return fetch('kagaz-auth/vendor/DejaVuSans.ttf').then(function (r) { return r.arrayBuffer(); }); }

  function save() {
    if (!src) { return; }
    say('Saving...');
    var needFont = anns.some(function (a) { return a.type === 'text'; });
    Promise.all([PDFLib.PDFDocument.load(src.bytes, {ignoreEncryption: false}), needFont ? fontBytes() : null]).then(function (r) {
      var pdf = r[0], font = null;
      if (r[1]) { pdf.registerFontkit(fontkit); }
      return (r[1] ? pdf.embedFont(r[1], {subset: true}) : Promise.resolve(null)).then(function (f) {
        font = f;
        return anns.reduce(function (chain, a) {
          return chain.then(function () {
            var page = pdf.getPage(a.page), H = page.getHeight(), c = a.color ? hex(a.color) : [0, 0, 0], rgb = PDFLib.rgb;
            if (a.type === 'text') { page.drawText(a.text, {x: a.x, y: H - a.y - a.size, size: a.size, font: font, color: rgb(c[0], c[1], c[2])}); }
            else if (a.type === 'highlight') { page.drawRectangle({x: a.x, y: H - a.y - a.h, width: a.w, height: a.h, color: rgb(1, 0.92, 0.23), opacity: 0.4}); }
            else if (a.type === 'box') { page.drawRectangle({x: a.x, y: H - a.y - a.h, width: a.w, height: a.h, color: rgb(c[0], c[1], c[2])}); }
            else if (a.type === 'draw') {
              for (var i = 1; i < a.points.length; i++) { page.drawLine({start: {x: a.points[i - 1][0], y: H - a.points[i - 1][1]}, end: {x: a.points[i][0], y: H - a.points[i][1]}, thickness: a.size / 6, color: rgb(c[0], c[1], c[2]), lineCap: PDFLib.LineCapStyle.Round}); }
            } else if (a.type === 'image') {
              return a.file.arrayBuffer().then(function (ib) { var bytes = new Uint8Array(ib); return a.file.type === 'image/png' ? pdf.embedPng(bytes) : pdf.embedJpg(bytes); }).then(function (im) { page.drawImage(im, {x: a.x, y: H - a.y - a.h, width: a.w, height: a.h}); });
            }
          });
        }, Promise.resolve()).then(function () { return pdf.save(); });
      });
    }).then(function (bytes) { download(src.name.replace(/\.pdf$/i, '') + '_edited.pdf', bytes); say('Saved ' + anns.length + ' change' + (anns.length === 1 ? '' : 's') + ' to a new file.'); })
      .catch(function (e) { say(e && e.message && /encrypt/i.test(e.message) ? 'This PDF is password protected. Unlock it first.' : 'The file could not be saved.'); });
  }
  $('save').addEventListener('click', save);
})();
