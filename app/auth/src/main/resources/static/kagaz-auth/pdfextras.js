/*
 * Browser-side OCR (tesseract.js) and PDF encryption (qpdf compiled to WebAssembly). Both engines and the
 * English and Hindi language data ship under vendor/, are loaded on first use and never touch the network.
 * Depends on pdf-lib (PDFLib) and pdfraster.js (KAGAZ_RASTER) already being on the page.
 */
window.KAGAZ_EXTRAS = (function () {
  var BASE = document.currentScript.src.replace(/pdfextras\.js.*$/, '');
  var loaded = {}, workers = {};

  function fail(msg) { var e = new Error(msg); e.userMessage = true; return e; }

  function script(path) {
    if (loaded[path]) { return loaded[path]; }
    loaded[path] = new Promise(function (resolve, reject) {
      var s = document.createElement('script'); s.src = BASE + path;
      s.onload = resolve; s.onerror = function () { delete loaded[path]; reject(fail('A part of this tool could not be loaded. Reload the page and try again.')); };
      document.head.appendChild(s);
    });
    return loaded[path];
  }

  function worker(lang, onStatus) {
    if (workers[lang]) { return workers[lang]; }
    workers[lang] = script('vendor/ocr/tesseract.min.js').then(function () {
      return Tesseract.createWorker(lang, 1, {
        workerPath: BASE + 'vendor/ocr/worker.min.js', corePath: BASE + 'vendor/ocr/core', langPath: BASE + 'vendor/ocr/lang',
        workerBlobURL: false, gzip: true,
        logger: function (m) { if (onStatus && m.status) { onStatus(m.status, m.progress); } }
      });
    }).catch(function (e) { delete workers[lang]; throw e; });
    return workers[lang];
  }

  /**
   * Recognises text on every chosen page. Resolves {text, bytes}: the recognised text and, when
   * opts.searchable is set, a PDF made of the page images with an invisible text layer.
   * opts: lang ('eng', 'hin' or 'eng+hin'), dpi, pages (0-based indexes), searchable, progress(done, total).
   */
  function ocr(pdfBytes, opts) {
    var R = window.KagazPdfRaster, dpi = Math.min(300, Math.max(100, opts.dpi || 200)), texts = [], pagePdfs = [];
    return Promise.all([R.open(pdfBytes), worker(opts.lang)]).then(function (r) {
      var doc = r[0], w = r[1], pick = opts.pages && opts.pages.length ? opts.pages : Array.from({length: doc.numPages}, function (_, i) { return i; });
      return pick.reduce(function (chain, idx, n) {
        return chain.then(function () {
          if (opts.progress) { opts.progress(n + 1, pick.length); }
          return doc.getPage(idx + 1).then(function (page) { return R.render(page, dpi / 72); }).then(function (rendered) {
            return w.recognize(rendered.canvas, {}, {text: true, pdf: !!opts.searchable}).then(function (res) {
              texts.push(res.data.text.replace(/\s+$/, ''));
              if (opts.searchable) { pagePdfs.push({bytes: new Uint8Array(res.data.pdf), scale: 72 / dpi}); }
            });
          });
        });
      }, Promise.resolve());
    }).then(function () {
      var text = texts.join('\n\n');
      if (!opts.searchable) { return {text: text, bytes: null}; }
      return PDFLib.PDFDocument.create().then(function (out) {
        return pagePdfs.reduce(function (chain, p) {
          return chain.then(function () { return PDFLib.PDFDocument.load(p.bytes).then(function (src) { return out.copyPages(src, src.getPageIndices()); }); }).then(function (pages) {
            pages.forEach(function (pg) { pg.scale(p.scale, p.scale); out.addPage(pg); });
          });
        }, Promise.resolve()).then(function () { return out.save(); });
      }).then(function (bytes) { return {text: text, bytes: bytes}; });
    });
  }

  function qpdf(args, input, failure) {
    return script('vendor/qpdf.js').then(function () {
      return window.Module({locateFile: function () { return BASE + 'vendor/qpdf.wasm'; }});
    }).then(function (q) {
      q.FS.writeFile('/in.pdf', input);
      var code = 0;
      try { code = q.callMain(args.concat(['/in.pdf', '/out.pdf'])); } catch (e) { code = typeof e.status === 'number' ? e.status : 2; }
      var out = null;
      try { out = q.FS.readFile('/out.pdf'); } catch (e) { out = null; }
      if (!out || code === 2) {
        throw fail(failure);
      }
      return out;
    });
  }

  /** Opens with `userPassword`; `ownerPassword` defaults to it. perms: {print, copy, edit} booleans. */
  function protect(bytes, userPassword, ownerPassword, perms) {
    if (!userPassword) { throw fail('Enter a password.'); }
    return qpdf(['--encrypt', userPassword, ownerPassword || userPassword, '256',
      '--print=' + (perms.print ? 'full' : 'none'), '--extract=' + (perms.copy ? 'y' : 'n'), '--modify=' + (perms.edit ? 'all' : 'none'), '--'], bytes, 'This file could not be protected. It may be damaged.');
  }

  function unlock(bytes, password) {
    return qpdf(['--password=' + (password || ''), '--decrypt'], bytes, 'That password is not correct, or the file is damaged.');
  }

  return {ocr: ocr, protect: protect, unlock: unlock};
})();
