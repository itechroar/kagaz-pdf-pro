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

  var XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
  function zip(files) {
    var o = {};
    Object.keys(files).forEach(function (k) { o[k] = fflate.strToU8(files[k]); });
    return fflate.zipSync(o);
  }

  /** Rows of cells per page: text runs on one baseline, split into cells wherever the gap is wider than a word space. */
  function pageRows(pdfBytes) {
    return window.KagazPdfRaster.open(pdfBytes).then(function (doc) {
      var pages = [], chain = Promise.resolve();
      for (var n = 1; n <= doc.numPages; n++) {
        (function (num) {
          chain = chain.then(function () { return doc.getPage(num); }).then(function (page) { return page.getTextContent(); }).then(function (content) {
            var items = content.items.filter(function (i) { return i.str.trim(); }).map(function (i) { return {s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 10}; });
            items.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
            var rows = [];
            items.forEach(function (it) {
              var row = rows[rows.length - 1];
              if (!row || Math.abs(row.y - it.y) > Math.max(2, it.h * 0.4)) { row = {y: it.y, cells: []}; rows.push(row); }
              row.cells.push(it);
            });
            pages.push(rows.map(function (row) {
              row.cells.sort(function (a, b) { return a.x - b.x; });
              var cells = [];
              row.cells.forEach(function (c) {
                var last = cells[cells.length - 1];
                if (last && c.x - last.end < c.h * 0.8) { last.text += (c.x - last.end > c.h * 0.15 ? ' ' : '') + c.s; last.end = c.x + c.w; } else { cells.push({text: c.s, end: c.x + c.w}); }
              });
              return cells.map(function (c) { return c.text; });
            }));
          });
        })(n);
      }
      return chain.then(function () { doc.destroy(); return pages; });
    });
  }

  /** Word file holding the text of the PDF, one paragraph per line. Layout, pictures and fonts are not kept. */
  function toWord(pdfBytes) {
    return pageRows(pdfBytes).then(function (pages) {
      var body = pages.map(function (rows, i) {
        var paras = rows.map(function (cells) { return '<w:p><w:r><w:t xml:space="preserve">' + esc(cells.join(' ')) + '</w:t></w:r></w:p>'; }).join('');
        return paras + (i < pages.length - 1 ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '');
      }).join('');
      return zip({
        '[Content_Types].xml': XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        '_rels/.rels': XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        'word/document.xml': XML + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '</w:body></w:document>'
      });
    });
  }

  function column(i) { var s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) { s = String.fromCharCode(65 + (i - 1) % 26) + s; } return s; }

  /** Excel workbook with one sheet per page; each text line becomes a row and wide gaps start a new column. */
  function toExcel(pdfBytes) {
    return pageRows(pdfBytes).then(function (pages) {
      var files = {};
      var sheets = pages.map(function (rows, i) {
        var data = rows.map(function (cells, r) {
          return '<row r="' + (r + 1) + '">' + cells.map(function (t, c) {
            var ref = column(c) + (r + 1), clean = t.replace(/,/g, '');
            return /^-?\d+(\.\d+)?$/.test(clean) && !/^0\d/.test(clean) ? '<c r="' + ref + '"><v>' + clean + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(t) + '</t></is></c>';
          }).join('') + '</row>';
        }).join('');
        files['xl/worksheets/sheet' + (i + 1) + '.xml'] = XML + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + data + '</sheetData></worksheet>';
        return i + 1;
      });
      files['[Content_Types].xml'] = XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + sheets.map(function (n) { return '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>';
      files['_rels/.rels'] = XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
      files['xl/workbook.xml'] = XML + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map(function (n) { return '<sheet name="Page ' + n + '" sheetId="' + n + '" r:id="rId' + n + '"/>'; }).join('') + '</sheets></workbook>';
      files['xl/_rels/workbook.xml.rels'] = XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map(function (n) { return '<Relationship Id="rId' + n + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/>'; }).join('') + '</Relationships>';
      return zip(files);
    });
  }

  return {ocr: ocr, protect: protect, unlock: unlock, toWord: toWord, toExcel: toExcel};
})();
