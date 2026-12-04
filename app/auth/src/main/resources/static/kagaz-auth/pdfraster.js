/**
 * Browser-side PDF tools that need to draw pages (pdf.js on a canvas): invert colours, greyscale,
 * compress to a size, redact text, compare, search and copy text. Page-drawing tools rebuild the file
 * from page pictures, so the text in their output is no longer selectable; the lossless tools in
 * pdftools.js keep it. Needs a DOM (canvas), pdfjsLib and PDFLib globals. Files never leave the page.
 */
(function (root, factory) { root.KagazPdfRaster = factory(root.pdfjsLib, root.PDFLib); })(typeof self !== 'undefined' ? self : this, function (pdfjsLib, PDFLib) {
  function fail(message) { var e = new Error(message); e.userMessage = true; return e; }

  function open(bytes, password) {
    return pdfjsLib.getDocument({data: bytes.slice(), password: password || undefined}).promise.catch(function (e) {
      if (e && e.name === 'PasswordException') { throw fail('This PDF is password protected. Unlock it first.'); }
      throw fail('This file could not be read as a PDF.');
    });
  }

  function canvasFor(width, height) {
    var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(width)); c.height = Math.max(1, Math.round(height)); return c;
  }

  function render(page, scale) {
    var vp = page.getViewport({scale: scale}), c = canvasFor(vp.width, vp.height), ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    return page.render({canvasContext: ctx, viewport: vp}).promise.then(function () { return {canvas: c, viewport: vp}; });
  }

  function filterPixels(canvas, how) {
    if (!how || how === 'none') { return; }
    var ctx = canvas.getContext('2d'), img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      if (how === 'invert') { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; }
      else if (how === 'grey') { var g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); d[i] = d[i + 1] = d[i + 2] = g; }
    }
    ctx.putImageData(img, 0, 0);
  }

  function jpeg(canvas, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) { if (!b) { reject(fail('The page could not be encoded.')); return; } b.arrayBuffer().then(function (ab) { resolve(new Uint8Array(ab)); }); }, 'image/jpeg', quality);
    });
  }

  /**
   * Renders every page (optionally filtered / drawn on) and rebuilds the PDF at the original page size.
   * opts: {scale (render zoom, 1 = 72 dpi), quality (0-1), filter, onPage(page, canvas, viewport) -> Promise, progress(i, n)}
   */
  function rasterize(bytes, opts) {
    opts = opts || {};
    var scale = opts.scale || 2, quality = opts.quality || 0.85;
    return open(bytes, opts.password).then(function (doc) {
      return PDFLib.PDFDocument.create().then(function (out) {
        var chain = Promise.resolve();
        for (var i = 1; i <= doc.numPages; i++) {
          (function (n) {
            chain = chain.then(function () {
              if (opts.progress) { opts.progress(n, doc.numPages); }
              return doc.getPage(n).then(function (page) {
                var size = page.getViewport({scale: 1});
                return render(page, scale).then(function (r) {
                  filterPixels(r.canvas, opts.filter);
                  return Promise.resolve(opts.onPage ? opts.onPage(page, r.canvas, r.viewport) : null).then(function () { return jpeg(r.canvas, quality); }).then(function (jb) {
                    return out.embedJpg(jb).then(function (img) {
                      var p = out.addPage([size.width, size.height]); p.drawImage(img, {x: 0, y: 0, width: size.width, height: size.height});
                    });
                  });
                });
              });
            });
          })(i);
        }
        return chain.then(function () { doc.destroy(); return out.save({useObjectStreams: true}); });
      });
    });
  }

  /**
   * Smaller file: first a lossless re-save, then page pictures at falling quality until the target (bytes) is met.
   * Resolves to {bytes, mode: "lossless" | "pictures" | "closest", quality}.
   */
  function compress(bytes, targetBytes, opts) {
    opts = opts || {};
    return PDFLib.PDFDocument.load(bytes, {updateMetadata: false}).then(function (d) { return d.save({useObjectStreams: true}); }).catch(function () { return bytes; }).then(function (lossless) {
      if (!targetBytes && !opts.forcePictures) { return {bytes: lossless.length < bytes.length ? lossless : bytes, mode: 'lossless', quality: 1}; }
      if (targetBytes && lossless.length <= targetBytes) { return {bytes: lossless, mode: 'lossless', quality: 1}; }
      var steps = targetBytes ? [[2, 0.8], [1.5, 0.7], [1.25, 0.6], [1, 0.5], [0.85, 0.4], [0.7, 0.3]] : [[opts.scale || 1.5, opts.quality || 0.6]];
      var best = null;
      return steps.reduce(function (chain, st) {
        return chain.then(function (done) {
          if (done) { return done; }
          return rasterize(bytes, {scale: st[0], quality: st[1], filter: opts.filter, progress: opts.progress}).then(function (out) {
            if (!best || out.length < best.bytes.length) { best = {bytes: out, mode: 'closest', quality: st[1]}; }
            if (!targetBytes || out.length <= targetBytes) { return {bytes: out, mode: 'pictures', quality: st[1]}; }
            return null;
          });
        });
      }, Promise.resolve(null)).then(function (r) { return r || best; });
    });
  }

  /** Text lines of a page: items grouped by baseline, left to right. */
  function pageLines(page) {
    return page.getTextContent().then(function (tc) {
      var rows = [];
      tc.items.forEach(function (it) {
        if (!it.str) { return; }
        var y = it.transform[5], x = it.transform[4], row = null;
        for (var i = 0; i < rows.length; i++) { if (Math.abs(rows[i].y - y) < 2) { row = rows[i]; break; } }
        if (!row) { row = {y: y, items: []}; rows.push(row); }
        row.items.push({x: x, s: it.str});
      });
      rows.sort(function (a, b) { return b.y - a.y; });
      return rows.map(function (r) { r.items.sort(function (a, b) { return a.x - b.x; }); return r.items.map(function (i) { return i.s; }).join(' ').replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    });
  }

  /** Text of every page as an array of line arrays. */
  function textOf(bytes, password) {
    return open(bytes, password).then(function (doc) {
      var out = [], chain = Promise.resolve();
      for (var i = 1; i <= doc.numPages; i++) { (function (n) { chain = chain.then(function () { return doc.getPage(n).then(pageLines).then(function (l) { out.push(l); }); }); })(i); }
      return chain.then(function () { doc.destroy(); return out; });
    });
  }

  /** Matches of term in the files: [{file, page, line}]. */
  function search(files, term, opts) {
    var needle = String((opts && opts.caseSensitive) ? term : String(term).toLowerCase());
    if (!needle) { return Promise.reject(fail('Enter the text to search for.')); }
    var hits = [];
    return files.reduce(function (chain, f) {
      return chain.then(function () {
        return textOf(f.bytes).then(function (pages) {
          pages.forEach(function (lines, pi) {
            lines.forEach(function (line) {
              var hay = (opts && opts.caseSensitive) ? line : line.toLowerCase();
              if (hay.indexOf(needle) !== -1) { hits.push({file: f.name, page: pi + 1, line: line}); }
            });
          });
        });
      });
    }, Promise.resolve()).then(function () { return hits; });
  }

  /**
   * Blacks out every occurrence of the terms and rebuilds the pages as pictures, so the text is gone for
   * good. A match inside a longer text run is boxed in proportion to its characters, so it can be a little
   * wider or narrower than the word; check the result.
   */
  function redact(bytes, terms, opts) {
    opts = opts || {};
    var list = terms.map(function (t) { return String(t).trim(); }).filter(Boolean), found = 0;
    if (!list.length) { return Promise.reject(fail('Enter at least one word or phrase to remove.')); }
    var cs = !!opts.caseSensitive;
    return rasterize(bytes, {
      scale: opts.scale || 2, quality: 0.9, progress: opts.progress,
      onPage: function (page, canvas, viewport) {
        return page.getTextContent().then(function (tc) {
          var ctx = canvas.getContext('2d'); ctx.fillStyle = '#000';
          tc.items.forEach(function (it) {
            if (!it.str) { return; }
            var hay = cs ? it.str : it.str.toLowerCase(), tx = pdfjsLib.Util.transform(viewport.transform, it.transform);
            var w = it.width * viewport.scale, h = Math.hypot(tx[2], tx[3]), per = w / it.str.length;
            list.forEach(function (term) {
              var needle = cs ? term : term.toLowerCase(), at = hay.indexOf(needle);
              while (at !== -1) {
                ctx.fillRect(tx[4] + at * per - 1, tx[5] - h * 0.85, needle.length * per + 2, h * 1.1); found++;
                at = hay.indexOf(needle, at + needle.length);
              }
            });
          });
        });
      }
    }).then(function (out) { return {bytes: out, matches: found}; });
  }

  function lcsDiff(a, b) {
    var n = a.length, m = b.length, t = [], i, j;
    for (i = 0; i <= n; i++) { t.push(new Array(m + 1).fill(0)); }
    for (i = n - 1; i >= 0; i--) { for (j = m - 1; j >= 0; j--) { t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]); } }
    var removed = [], added = []; i = 0; j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) { removed.push(a[i++]); } else { added.push(b[j++]); }
    }
    while (i < n) { removed.push(a[i++]); } while (j < m) { added.push(b[j++]); }
    return {removed: removed, added: added};
  }

  /**
   * Page-by-page comparison. Resolves to {pages: [{page, state: "same"|"changed"|"only-in-first"|"only-in-second", removed, added, changedPixels}], bytes}
   * where bytes is a PDF of the changed pages with the differences marked (null when nothing differs).
   */
  function compare(bytesA, bytesB, opts) {
    var scale = (opts && opts.scale) || 1.2;
    return Promise.all([open(bytesA), open(bytesB)]).then(function (docs) {
      var a = docs[0], b = docs[1], n = Math.max(a.numPages, b.numPages), report = [], marked = [], chain = Promise.resolve();
      for (var i = 1; i <= n; i++) {
        (function (p) {
          chain = chain.then(function () {
            if (p > a.numPages || p > b.numPages) { report.push({page: p, state: p > a.numPages ? 'only-in-second' : 'only-in-first', removed: [], added: [], changedPixels: 0}); return null; }
            return Promise.all([a.getPage(p), b.getPage(p)]).then(function (pg) {
              return Promise.all([pageLines(pg[0]), pageLines(pg[1]), render(pg[0], scale), render(pg[1], scale)]).then(function (r) {
                var d = lcsDiff(r[0], r[1]), ca = r[2].canvas, cb = r[3].canvas, w = Math.max(ca.width, cb.width), h = Math.max(ca.height, cb.height);
                var out = canvasFor(w, h), ctx = out.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
                var da = ca.getContext('2d').getImageData(0, 0, ca.width, ca.height).data, db = cb.getContext('2d').getImageData(0, 0, cb.width, cb.height).data;
                var img = ctx.createImageData(w, h), px = img.data, changed = 0, x, y;
                for (y = 0; y < h; y++) {
                  for (x = 0; x < w; x++) {
                    var o = (y * w + x) * 4, ia = (y < ca.height && x < ca.width) ? (y * ca.width + x) * 4 : -1, ib = (y < cb.height && x < cb.width) ? (y * cb.width + x) * 4 : -1;
                    var la = ia < 0 ? 255 : (da[ia] + da[ia + 1] + da[ia + 2]) / 3, lb = ib < 0 ? 255 : (db[ib] + db[ib + 1] + db[ib + 2]) / 3;
                    if (Math.abs(la - lb) > 48) { changed++; px[o] = la < lb ? 220 : 0; px[o + 1] = la < lb ? 30 : 140; px[o + 2] = la < lb ? 30 : 60; px[o + 3] = 255; }
                    else { var g = Math.round(235 - (255 - la) * 0.35); px[o] = px[o + 1] = px[o + 2] = g; px[o + 3] = 255; }
                  }
                }
                ctx.putImageData(img, 0, 0);
                var same = !d.removed.length && !d.added.length && changed < 20;
                report.push({page: p, state: same ? 'same' : 'changed', removed: d.removed, added: d.added, changedPixels: changed});
                if (!same) { return jpeg(out, 0.85).then(function (jb) { marked.push({jpg: jb, w: w / scale, h: h / scale}); }); }
                return null;
              });
            });
          });
        })(i);
      }
      return chain.then(function () {
        a.destroy(); b.destroy();
        if (!marked.length) { return {pages: report, bytes: null}; }
        return PDFLib.PDFDocument.create().then(function (out) {
          return marked.reduce(function (c, m) {
            return c.then(function () { return out.embedJpg(m.jpg).then(function (img) { var pg = out.addPage([m.w, m.h]); pg.drawImage(img, {x: 0, y: 0, width: m.w, height: m.h}); }); });
          }, Promise.resolve()).then(function () { return out.save(); });
        }).then(function (bytes) { return {pages: report, bytes: bytes}; });
      });
    });
  }

  /** Draws every page into container as canvases (a plain reader that also works where the system has no PDF viewer). */
  function view(container, bytes, opts) {
    var scale = (opts && opts.scale) || 1.3;
    container.textContent = '';
    return open(bytes).then(function (doc) {
      var chain = Promise.resolve();
      for (var i = 1; i <= doc.numPages; i++) {
        (function (n) {
          chain = chain.then(function () {
            return doc.getPage(n).then(function (page) {
              return render(page, scale).then(function (r) { r.canvas.className = 'pdfpage'; r.canvas.setAttribute('aria-label', 'Page ' + n + ' of ' + doc.numPages); container.appendChild(r.canvas); });
            });
          });
        })(i);
      }
      return chain.then(function () { return doc.numPages; });
    });
  }

  return {open: open, render: render, rasterize: rasterize, compress: compress, textOf: textOf, search: search, redact: redact, compare: compare, view: view, lcsDiff: lcsDiff};
});
