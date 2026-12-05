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

  function pageLines(pdfBytes) {
    return pageRows(pdfBytes).then(function (pages) { return pages.map(function (rows) { return rows.map(function (cells) { return cells.join(' '); }); }); });
  }

  function textToHtml(pdfBytes, title) {
    return pageLines(pdfBytes).then(function (pages) {
      var body = pages.map(function (lines, i) { return '<section><h2>Page ' + (i + 1) + '</h2>' + lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') + '</section>'; }).join('');
      return fflate.strToU8('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title></head><body>' + body + '</body></html>');
    });
  }

  function textToMarkdown(pdfBytes) {
    return pageLines(pdfBytes).then(function (pages) {
      return fflate.strToU8(pages.map(function (lines) { return lines.join('\n\n'); }).join('\n\n---\n\n') + '\n');
    });
  }

  function rtfText(t) {
    return Array.from(t).map(function (ch) {
      var c = ch.codePointAt(0);
      if (ch === '\\' || ch === '{' || ch === '}') { return '\\' + ch; }
      if (c < 128) { return ch; }
      var units = c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 0x3ff)] : [c];
      return units.map(function (u) { return '\\u' + (u > 32767 ? u - 65536 : u) + '?'; }).join('');
    }).join('');
  }

  function textToRtf(pdfBytes) {
    return pageLines(pdfBytes).then(function (pages) {
      var body = pages.map(function (lines, i) { return lines.map(function (l) { return rtfText(l) + '\\par\n'; }).join('') + (i < pages.length - 1 ? '\\page\n' : ''); }).join('');
      return fflate.strToU8('{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\\fs22\n' + body + '}');
    });
  }

  /** Makes the file open the way the options ask: bars hidden, page layout, title in the window bar. */
  function viewerPreferences(bytes, o) {
    return PDFLib.PDFDocument.load(bytes).then(function (doc) {
      var N = PDFLib.PDFName, prefs = doc.context.obj({});
      [['HideToolbar', o.hideToolbar], ['HideMenubar', o.hideMenubar], ['HideWindowUI', o.hideWindowUI], ['FitWindow', o.fitWindow], ['CenterWindow', o.centerWindow], ['DisplayDocTitle', o.displayTitle]].forEach(function (p) {
        if (p[1]) { prefs.set(N.of(p[0]), PDFLib.PDFBool.True); }
      });
      doc.catalog.set(N.of('ViewerPreferences'), prefs);
      if (o.layout) { doc.catalog.set(N.of('PageLayout'), N.of(o.layout)); }
      if (o.mode) { doc.catalog.set(N.of('PageMode'), N.of(o.mode)); }
      if (o.displayTitle && o.title) { doc.setTitle(o.title); }
      return doc.save();
    });
  }

  /**
   * Rewrites the file from its objects, which rebuilds a broken cross-reference table. qpdf goes first;
   * pdf-lib is the fallback because it reads objects in order and ignores the table, which qpdf's
   * WebAssembly build cannot recover from.
   */
  function repair(bytes) {
    return qpdf([], bytes, 'x').catch(function () {
      return PDFLib.PDFDocument.load(bytes, {updateMetadata: false}).then(function (doc) { return doc.save(); });
    }).catch(function () { throw fail('This file is too damaged to repair.'); });
  }

  function canvasBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) { return b ? resolve(b) : reject(fail('The page could not be drawn.')); }, type, quality);
    }).then(function (b) { return b.arrayBuffer(); }).then(function (a) { return new Uint8Array(a); });
  }

  /** Replaces every page by a picture of it. The result has no selectable text and no form fields. */
  function rasterize(bytes, dpi, progress) {
    var R = window.KagazPdfRaster, scale = Math.min(300, Math.max(72, dpi || 150)) / 72;
    return Promise.all([R.open(bytes), PDFLib.PDFDocument.create()]).then(function (r) {
      var doc = r[0], out = r[1], chain = Promise.resolve();
      for (var n = 1; n <= doc.numPages; n++) {
        (function (num) {
          chain = chain.then(function () { if (progress) { progress(num, doc.numPages); } return doc.getPage(num); }).then(function (page) { return R.render(page, scale); }).then(function (rendered) {
            return canvasBlob(rendered.canvas, 'image/jpeg', 0.85).then(function (jpg) { return out.embedJpg(jpg); }).then(function (img) {
              var w = rendered.canvas.width / scale, h = rendered.canvas.height / scale, pg = out.addPage([w, h]);
              pg.drawImage(img, {x: 0, y: 0, width: w, height: h});
            });
          });
        })(n);
      }
      return chain.then(function () { doc.destroy(); return out.save(); });
    });
  }

  function latin1(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 8192) { s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); } return s; }

  /** What the file says about itself: PDF/A level from its XMP block, plus encryption, colour profile and active content. */
  function checkPdfA(bytes) {
    return PDFLib.PDFDocument.load(bytes, {ignoreEncryption: true, updateMetadata: false}).then(function (doc) {
      var N = PDFLib.PDFName, lines = [], meta = doc.catalog.lookup(N.of('Metadata')), xmp = '';
      if (meta && meta.contents !== undefined) {
        try { xmp = new TextDecoder().decode(PDFLib.decodePDFRawStream(meta).decode()); } catch (e) { xmp = ''; }
      }
      var part = /pdfaid:part(?:>|=")\s*(\d)/.exec(xmp), conf = /pdfaid:conformance(?:>|=")\s*([A-Za-z])/.exec(xmp);
      lines.push(part ? 'Declares PDF/A-' + part[1] + (conf ? conf[1].toLowerCase() : '') + ' in its metadata.' : 'Does not declare PDF/A in its metadata, so it is not an archive file.');
      lines.push(doc.isEncrypted ? 'Encrypted: PDF/A does not allow this.' : 'Not encrypted.');
      lines.push(doc.catalog.has(N.of('OutputIntents')) ? 'Has a colour profile (output intent).' : 'No colour profile (output intent). PDF/A needs one when colours are device-dependent.');
      var raw = latin1(bytes);
      lines.push(/\/JavaScript\b|\/JS\b/.test(raw) ? 'Contains JavaScript: PDF/A does not allow this.' : 'No JavaScript found.');
      lines.push(/\/EmbeddedFile\b/.test(raw) ? 'Contains embedded files: only PDF/A-3 allows these.' : 'No embedded files.');
      lines.push('', 'This reads what the file declares. It does not test fonts, colour spaces or structure, so use a full validator such as veraPDF before you rely on it.');
      return lines.join('\n');
    });
  }

  /** Basic accessibility signals: tags, language, title, and whether pages have text at all. */
  function checkAccessibility(bytes) {
    var R = window.KagazPdfRaster;
    return Promise.all([PDFLib.PDFDocument.load(bytes, {ignoreEncryption: true, updateMetadata: false}), R.open(bytes)]).then(function (r) {
      var doc = r[0], pdf = r[1], N = PDFLib.PDFName, cat = doc.catalog, mark = cat.lookup(N.of('MarkInfo')), prefs = cat.lookup(N.of('ViewerPreferences')), withText = 0, chain = Promise.resolve();
      for (var n = 1; n <= pdf.numPages; n++) {
        (function (num) { chain = chain.then(function () { return pdf.getPage(num); }).then(function (p) { return p.getTextContent(); }).then(function (c) { if (c.items.some(function (i) { return i.str.trim(); })) { withText++; } }); })(n);
      }
      return chain.then(function () {
        var total = pdf.numPages, title = doc.getTitle(), lang = cat.lookup(N.of('Lang')), tagged = mark && mark.lookup && mark.lookup(N.of('Marked')) === PDFLib.PDFBool.True;
        var shows = prefs && prefs.lookup && prefs.lookup(N.of('DisplayDocTitle')) === PDFLib.PDFBool.True;
        pdf.destroy();
        var rows = [
          [tagged, 'Marked as a tagged PDF', 'Not marked as tagged'],
          [cat.has(N.of('StructTreeRoot')), 'Has a structure tree (headings, lists, reading order)', 'No structure tree, so screen readers cannot follow the reading order'],
          [!!lang, 'Language is set', 'Language is not set'],
          [!!title, 'Has a title' + (shows ? ' shown in the window bar' : ' (not set to show in the window bar)'), 'No title'],
          [withText === total, 'Every page has real text (' + total + ' of ' + total + ')', withText + ' of ' + total + ' pages have text; the rest look like scans, so run OCR']
        ];
        return rows.map(function (x) { return (x[0] ? 'Pass: ' : 'Fix: ') + (x[0] ? x[1] : x[2]); }).join('\n') + '\n\nThis checks the basics only. Picture descriptions and colour contrast need a person or a full checker such as PAC.';
      });
    });
  }

  var DIGESTS = [['SHA-256', [0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01]], ['SHA-384', [0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x02]], ['SHA-512', [0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x03]], ['SHA-1', [0x2b, 0x0e, 0x03, 0x02, 0x1a]]];
  var MESSAGE_DIGEST = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x09, 0x04];
  var COMMON_NAME = [0x55, 0x04, 0x03];

  function find(hay, needle, from) {
    outer: for (var i = from || 0; i <= hay.length - needle.length; i++) {
      for (var j = 0; j < needle.length; j++) { if (hay[i + j] !== needle[j]) { continue outer; } }
      return i;
    }
    return -1;
  }

  function derLength(b, at) {
    if (b[at] < 0x80) { return {len: b[at], size: 1}; }
    var n = b[at] & 0x7f, len = 0;
    for (var i = 1; i <= n; i++) { len = len * 256 + b[at + i]; }
    return {len: len, size: 1 + n};
  }

  function commonNames(cms) {
    var names = [], at = 0;
    while ((at = find(cms, COMMON_NAME, at)) >= 0) {
      var l = derLength(cms, at + 4), start = at + 4 + l.size;
      var name = new TextDecoder().decode(cms.subarray(start, start + l.len));
      if (name && names.indexOf(name) < 0) { names.push(name); }
      at += 3;
    }
    return names;
  }

  function hex(a) { return Array.from(a).map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }

  /** Whether each signature still matches the bytes it covers. It does not check the certificate chain or the signature maths. */
  function verifySignatures(bytes) {
    if (!window.crypto || !window.crypto.subtle) { return Promise.reject(fail('This needs a secure page (https or localhost).')); }
    var raw = latin1(bytes), re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g, m, found = [];
    while ((m = re.exec(raw))) { found.push({at: m.index, r: [+m[1], +m[2], +m[3], +m[4]]}); }
    if (!found.length) { return Promise.resolve('No digital signatures in this file.'); }
    return found.reduce(function (chain, sig, n) {
      return chain.then(function (lines) {
        var a = sig.r[0], b = sig.r[1], c = sig.r[2], d = sig.r[3], label = 'Signature ' + (n + 1) + ': ';
        if (a !== 0 || a + b > c || c + d > bytes.length) { return lines.concat(label + 'its byte range is invalid, so it cannot be trusted.'); }
        var start = raw.lastIndexOf('obj', sig.at), end = raw.indexOf('endobj', sig.at), dict = raw.slice(start, end < 0 ? sig.at + 3000 : end);
        var name = /\/Name\s*\(([^)]*)\)/.exec(dict), when = /\/M\s*\(D:(\d{4})(\d\d)(\d\d)/.exec(dict), hexText = raw.slice(b + 1, c - 1).replace(/[^0-9a-fA-F]/g, '');
        var cms = new Uint8Array(hexText.length / 2);
        for (var i = 0; i < cms.length; i++) { cms[i] = parseInt(hexText.substr(i * 2, 2), 16); }
        var head = cms[1] < 0x80 ? 2 : 2 + (cms[1] & 0x7f), total = head + derLength(cms, 1).len;
        cms = cms.subarray(0, Math.min(total, cms.length));
        var alg = DIGESTS.filter(function (x) { return find(cms, x[1]) >= 0; })[0], at = find(cms, MESSAGE_DIGEST);
        var info = [name ? 'signer field "' + name[1] + '"' : null, when ? 'dated ' + when[1] + '-' + when[2] + '-' + when[3] : null, commonNames(cms).length ? 'certificate names: ' + commonNames(cms).join(', ') : null].filter(Boolean).join('; ');
        if (!alg || at < 0) { return lines.concat(label + 'its format is not one this check can read.' + (info ? ' (' + info + ')' : '')); }
        var tail = at + MESSAGE_DIGEST.length, setLen = derLength(cms, tail + 1), octet = tail + 1 + setLen.size, dl = derLength(cms, octet + 1), want = cms.subarray(octet + 1 + dl.size, octet + 1 + dl.size + dl.len);
        var signed = new Uint8Array(b + d); signed.set(bytes.subarray(0, b)); signed.set(bytes.subarray(c, c + d), b);
        return crypto.subtle.digest(alg[0], signed).then(function (got) {
          var same = hex(new Uint8Array(got)) === hex(want), whole = c + d === bytes.length;
          var verdict = !same ? 'the file was CHANGED after it was signed.' : (whole ? 'the file is unchanged since it was signed.' : 'the signed part is unchanged, but more was added after signing.');
          return lines.concat(label + verdict + (info ? ' (' + info + ')' : ''));
        });
      });
    }, Promise.resolve([])).then(function (lines) {
      return lines.join('\n') + '\n\nThis does not check who the signer is or whether their certificate is trusted.';
    });
  }

  function svgToImage(file) {
    return file.text().then(function (text) {
      var doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement;
      if (!svg || svg.nodeName.toLowerCase() !== 'svg') { throw fail(file.name + ' is not a valid SVG file.'); }
      var box = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), w = parseFloat(svg.getAttribute('width')) || box[2] || 800, h = parseFloat(svg.getAttribute('height')) || box[3] || 600;
      svg.setAttribute('width', w); svg.setAttribute('height', h);
      var url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], {type: 'image/svg+xml'}));
      return new Promise(function (resolve, reject) {
        var img = new Image(); img.onload = function () { resolve(img); }; img.onerror = function () { reject(fail(file.name + ' could not be drawn.')); }; img.src = url;
      }).then(function (img) {
        var scale = Math.min(3, 4000 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        return canvasBlob(c, 'image/png').then(function (png) { return {png: png, w: w, h: h}; });
      });
    });
  }

  /** One page per SVG, sized to the drawing (96 CSS pixels to the inch). The drawing becomes a picture, not vectors. */
  function svgToPdf(files) {
    return PDFLib.PDFDocument.create().then(function (out) {
      return files.reduce(function (chain, f) {
        return chain.then(function () { return svgToImage(f); }).then(function (s) {
          return out.embedPng(s.png).then(function (img) { var pg = out.addPage([s.w * 0.75, s.h * 0.75]); pg.drawImage(img, {x: 0, y: 0, width: s.w * 0.75, height: s.h * 0.75}); });
        });
      }, Promise.resolve()).then(function () { return out.save(); });
    });
  }

  return {ocr: ocr, protect: protect, unlock: unlock, toWord: toWord, toExcel: toExcel, toHtml: textToHtml, toMarkdown: textToMarkdown, toRtf: textToRtf,
    viewerPreferences: viewerPreferences, repair: repair, rasterize: rasterize, checkPdfA: checkPdfA, checkAccessibility: checkAccessibility, verifySignatures: verifySignatures, svgToPdf: svgToPdf};
})();
