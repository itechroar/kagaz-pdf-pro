/**
 * Browser-side PDF tools built on pdf-lib: merge, split, extract, remove, reorder, rotate, crop, resize,
 * watermark, page numbers, document info, bookmarks, forms, flatten, several pages per sheet, booklet,
 * halve, poster, overlay, stamp an image and extract images. Files never leave the page, so it works
 * offline in the app pages, the Studio site, the desktop app and the Android app.
 *
 * Every function takes Uint8Array input and resolves to Uint8Array (or [{name, bytes}] for several
 * files). Encrypted PDFs are refused with a message: pdf-lib cannot decrypt them.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./vendor/pdf-lib.min.js'), require('./vendor/fflate.js'), require('./vendor/fontkit.umd.min.js'));
  } else {
    root.KagazPdfTools = factory(root.PDFLib, root.fflate, root.fontkit);
  }
})(typeof self !== 'undefined' ? self : this, function (PDFLib, fflate, fontkit) {
  var PDFDocument = PDFLib.PDFDocument, StandardFonts = PDFLib.StandardFonts, rgb = PDFLib.rgb, degrees = PDFLib.degrees;
  var MM = 72 / 25.4;
  var PAPER = {A3: [297, 420], A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6]};

  function fail(message) { var e = new Error(message); e.userMessage = true; return e; }

  function load(bytes, opts) {
    return PDFDocument.load(bytes, Object.assign({updateMetadata: false}, opts || {})).then(function (doc) {
      try { doc.getPageCount(); } catch (e) { throw fail('This file could not be read as a PDF.'); }
      return doc;
    }, function (e) {
      if (/encrypt/i.test(String(e && e.message))) { throw fail('This PDF is password protected. Unlock it first.'); }
      throw fail('This file could not be read as a PDF.');
    });
  }

  /** Page numbers (0-based, in written order) from text such as "1-3, 5, 8-", "odd", "even", "last". */
  function parseRanges(spec, total) {
    var text = String(spec == null ? '' : spec).trim().toLowerCase(), out = [];
    if (!text || text === 'all') { for (var a = 0; a < total; a++) { out.push(a); } return out; }
    text.split(/[,;\s]+/).filter(Boolean).forEach(function (tok) {
      var m;
      if (tok === 'odd' || tok === 'even') { for (var i = tok === 'odd' ? 0 : 1; i < total; i += 2) { out.push(i); } return; }
      if (tok === 'last') { out.push(total - 1); return; }
      if ((m = /^(\d+)$/.exec(tok))) { out.push(check(+m[1])); return; }
      if ((m = /^(\d*)-(\d*)$/.exec(tok)) && (m[1] || m[2])) {
        var from = m[1] ? +m[1] : 1, to = m[2] ? +m[2] : total;
        if (from > to) { throw fail('The range "' + tok + '" runs backwards.'); }
        check(from); check(to);
        for (var p = from; p <= to; p++) { out.push(p - 1); }
        return;
      }
      throw fail('"' + tok + '" is not a page or range.');
    });
    function check(n) {
      if (n < 1 || n > total) { throw fail('Page ' + n + ' does not exist: the file has ' + total + ' page' + (total === 1 ? '' : 's') + '.'); }
      return n - 1;
    }
    if (!out.length) { throw fail('No pages selected.'); }
    return out;
  }

  function save(doc) { return doc.save({useObjectStreams: true}); }

  function stem(name) { return String(name || 'document').replace(/\.pdf$/i, ''); }

  function copyPicked(doc, indexes) {
    return PDFDocument.create().then(function (out) {
      return out.copyPages(doc, indexes).then(function (pages) { pages.forEach(function (p) { out.addPage(p); }); return out; });
    });
  }

  function merge(buffers) {
    if (!buffers.length) { return Promise.reject(fail('Choose at least one PDF.')); }
    return PDFDocument.create().then(function (out) {
      return buffers.reduce(function (chain, bytes) {
        return chain.then(function () {
          return load(bytes).then(function (doc) {
            return out.copyPages(doc, doc.getPageIndices()).then(function (pages) { pages.forEach(function (p) { out.addPage(p); }); });
          });
        });
      }, Promise.resolve()).then(function () { return save(out); });
    });
  }

  /** mode "each": one file per page; "every": a file per `every` pages; "ranges": one file per comma-separated range. */
  function split(bytes, opts, baseName) {
    return load(bytes).then(function (doc) {
      var n = doc.getPageCount(), groups = [], base = stem(baseName);
      if (opts.mode === 'each') { for (var i = 0; i < n; i++) { groups.push([i]); } }
      else if (opts.mode === 'every') {
        var k = Math.max(1, Math.floor(+opts.every || 1));
        for (var s = 0; s < n; s += k) { var g = []; for (var j = s; j < Math.min(n, s + k); j++) { g.push(j); } groups.push(g); }
      } else {
        String(opts.ranges || '').split(',').map(function (t) { return t.trim(); }).filter(Boolean).forEach(function (t) { groups.push(parseRanges(t, n)); });
        if (!groups.length) { throw fail('Enter the ranges to split at, for example 1-3, 4-6.'); }
      }
      var width = String(groups.length).length;
      return groups.reduce(function (chain, g, idx) {
        return chain.then(function (acc) {
          return copyPicked(doc, g).then(save).then(function (out) {
            acc.push({name: base + '_' + String(idx + 1).padStart(Math.max(2, width), '0') + '.pdf', bytes: out}); return acc;
          });
        });
      }, Promise.resolve([]));
    });
  }

  /** Pages in the written order, repeats allowed. Serves extract and reorder. */
  function pick(bytes, spec) {
    return load(bytes).then(function (doc) { return copyPicked(doc, parseRanges(spec, doc.getPageCount())).then(save); });
  }

  function remove(bytes, spec) {
    return load(bytes).then(function (doc) {
      var n = doc.getPageCount(), drop = {};
      parseRanges(spec, n).forEach(function (p) { drop[p] = true; });
      var keep = []; for (var i = 0; i < n; i++) { if (!drop[i]) { keep.push(i); } }
      if (!keep.length) { throw fail('That would remove every page.'); }
      return copyPicked(doc, keep).then(save);
    });
  }

  function reverse(bytes) {
    return load(bytes).then(function (doc) {
      var idx = doc.getPageIndices().reverse();
      return copyPicked(doc, idx).then(save);
    });
  }

  function rotate(bytes, opts) {
    return load(bytes).then(function (doc) {
      var angle = ((Math.round((+opts.angle || 0) / 90) * 90) % 360 + 360) % 360;
      if (!angle) { throw fail('Choose a rotation of 90, 180 or 270 degrees.'); }
      var pages = doc.getPages();
      parseRanges(opts.pages, pages.length).forEach(function (i) {
        var cur = pages[i].getRotation().angle;
        pages[i].setRotation(degrees(((cur + angle) % 360 + 360) % 360));
      });
      return save(doc);
    });
  }

  /** Margins in millimetres to cut from each side. Sets both MediaBox and CropBox so every viewer agrees. */
  function crop(bytes, opts) {
    return load(bytes).then(function (doc) {
      var pages = doc.getPages(), m = {};
      ['top', 'right', 'bottom', 'left'].forEach(function (k) { m[k] = Math.max(0, +opts[k] || 0) * MM; });
      parseRanges(opts.pages, pages.length).forEach(function (i) {
        var p = pages[i], b = p.getCropBox ? p.getCropBox() : p.getMediaBox();
        var r = p.getRotation().angle, t = m.top, rt = m.right, bt = m.bottom, lf = m.left, tmp;
        if (r === 90) { tmp = [lf, t, rt, bt]; t = tmp[0]; rt = tmp[1]; bt = tmp[2]; lf = tmp[3]; }
        else if (r === 180) { tmp = [bt, lf, t, rt]; t = tmp[0]; rt = tmp[1]; bt = tmp[2]; lf = tmp[3]; }
        else if (r === 270) { tmp = [rt, bt, lf, t]; t = tmp[0]; rt = tmp[1]; bt = tmp[2]; lf = tmp[3]; }
        var w = b.width - lf - rt, h = b.height - t - bt;
        if (w < 10 || h < 10) { throw fail('Page ' + (i + 1) + ' would be left with almost nothing: reduce the margins.'); }
        p.setCropBox(b.x + lf, b.y + bt, w, h);
        p.setMediaBox(b.x + lf, b.y + bt, w, h);
      });
      return save(doc);
    });
  }

  /** Visual size in points and the rotation of a page. */
  function visual(page) {
    var s = page.getSize(), r = ((page.getRotation().angle % 360) + 360) % 360;
    return {w: r % 180 ? s.height : s.width, h: r % 180 ? s.width : s.height, rot: r, rawW: s.width, rawH: s.height};
  }

  /**
   * Draws an embedded page so that it appears upright (its /Rotate baked in) with its visual lower-left
   * corner at (X, Y), scaled by s. Embedded content ignores /Rotate, so it is turned the opposite way.
   */
  function drawBaked(target, emb, v, X, Y, s) {
    var o = {xScale: s, yScale: s};
    if (v.rot === 0) { o.x = X; o.y = Y; }
    else if (v.rot === 90) { o.x = X; o.y = Y + v.rawW * s; o.rotate = degrees(-90); }
    else if (v.rot === 180) { o.x = X + v.rawW * s; o.y = Y + v.rawH * s; o.rotate = degrees(-180); }
    else { o.x = X + v.rawH * s; o.y = Y; o.rotate = degrees(90); }
    target.drawPage(emb, o);
  }

  function paperSize(name, w, h, like) {
    var dims = PAPER[name] ? PAPER[name].slice() : [+w || 210, +h || 297];
    if (name === 'Same') { dims = [like.w / MM, like.h / MM]; }
    return dims;
  }

  function orient(dims, how, like) {
    var long = Math.max(dims[0], dims[1]), short = Math.min(dims[0], dims[1]);
    if (how === 'portrait') { return [short, long]; }
    if (how === 'landscape') { return [long, short]; }
    return like && like.w > like.h ? [long, short] : [short, long];
  }

  /** Scales each page onto a sheet of another size, centred. orientation "auto" follows each page. */
  function resize(bytes, opts) {
    return load(bytes).then(function (doc) {
      return PDFDocument.create().then(function (out) {
        var pages = doc.getPages();
        return out.embedPages(pages).then(function (embs) {
          pages.forEach(function (p, i) {
            var v = visual(p), dims = orient(paperSize(opts.size, opts.width, opts.height, v), opts.orientation, v);
            var W = dims[0] * MM, H = dims[1] * MM, s = Math.min(W / v.w, H / v.h);
            var np = out.addPage([W, H]);
            drawBaked(np, embs[i], v, (W - v.w * s) / 2, (H - v.h * s) / 2, s);
          });
          return save(out);
        });
      });
    });
  }

  function hexColor(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '#000000').trim());
    if (!m) { return rgb(0, 0, 0); }
    var n = parseInt(m[1], 16);
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }

  /** True when text has characters outside Latin-1 (the standard fonts cannot draw them). */
  function needsUnicode(text) { return /[^\x20-\x7E\xA0-\xFF]/.test(String(text)); }

  function textFont(doc, text, fontBytes, bold) {
    if (needsUnicode(text)) {
      if (!fontBytes) { throw fail('This text needs the built-in Unicode font, which could not be loaded.'); }
      doc.registerFontkit(fontkit);
      return doc.embedFont(fontBytes, {subset: true});
    }
    return doc.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
  }

  /** Raw-space point for a point given on the visual page (origin bottom-left). */
  function rawPoint(page, vx, vy) {
    var v = visual(page);
    if (v.rot === 0) { return [vx, vy]; }
    if (v.rot === 90) { return [v.rawW - vy, vx]; }
    if (v.rot === 180) { return [v.rawW - vx, v.rawH - vy]; }
    return [vy, v.rawH - vx];
  }

  function watermark(bytes, opts) {
    var text = String(opts.text || '').trim();
    if (!text) { return Promise.reject(fail('Enter the watermark text.')); }
    return load(bytes).then(function (doc) {
      return textFont(doc, text, opts.fontBytes, true).then(function (font) {
        var size = Math.max(4, +opts.size || 48), angle = +opts.angle || 0, opacity = Math.min(1, Math.max(0.02, opts.opacity == null ? 0.25 : +opts.opacity));
        var color = hexColor(opts.color || '#888888'), pages = doc.getPages(), tw = font.widthOfTextAtSize(text, size);
        parseRanges(opts.pages, pages.length).forEach(function (i) {
          var page = pages[i], v = visual(page), th = size * 0.7, rot = angle * Math.PI / 180;
          function put(cx, cy) {
            var dx = (tw / 2) * Math.cos(rot) - (th / 2) * Math.sin(rot), dy = (tw / 2) * Math.sin(rot) + (th / 2) * Math.cos(rot);
            var p = rawPoint(page, cx - dx, cy - dy);
            page.drawText(text, {x: p[0], y: p[1], size: size, font: font, color: color, opacity: opacity, rotate: degrees(angle + v.rot)});
          }
          if (opts.layout === 'tile') {
            var stepX = tw * 1.4, stepY = size * 3, count = 0;
            for (var y = stepY / 2; y < v.h + stepY && count < 600; y += stepY) {
              for (var x = ((Math.round(y / stepY) % 2) ? stepX / 2 : 0); x < v.w + stepX && count < 600; x += stepX) { put(x, y); count++; }
            }
          } else { put(v.w / 2, v.h / 2); }
        });
        return save(doc);
      });
    });
  }

  /** format uses {n} and {total}. position: bottom|top + left|center|right. */
  function pageNumbers(bytes, opts) {
    var format = opts.format || '{n}';
    return load(bytes).then(function (doc) {
      return textFont(doc, format, opts.fontBytes, false).then(function (font) {
        var pages = doc.getPages(), size = Math.max(4, +opts.size || 11), margin = Math.max(0, opts.margin == null ? 10 : +opts.margin) * MM;
        var start = Math.floor(+opts.start || 1), color = hexColor(opts.color || '#000000');
        var pos = String(opts.position || 'bottom-center').split('-');
        parseRanges(opts.pages, pages.length).forEach(function (i, k) {
          var page = pages[i], v = visual(page);
          if (opts.skipFirst && i === 0) { return; }
          var text = format.replace(/\{n\}/g, String(start + (opts.skipFirst ? k - 1 : k))).replace(/\{total\}/g, String(pages.length));
          var tw = font.widthOfTextAtSize(text, size);
          var x = pos[1] === 'left' ? margin : pos[1] === 'right' ? v.w - margin - tw : (v.w - tw) / 2;
          var y = pos[0] === 'top' ? v.h - margin - size : margin;
          var p = rawPoint(page, x, y);
          page.drawText(text, {x: p[0], y: p[1], size: size, font: font, color: color, rotate: degrees(v.rot)});
        });
        return save(doc);
      });
    });
  }

  function setInfo(bytes, info) {
    return load(bytes).then(function (doc) {
      function put(key, setter) { if (info[key] != null && info[key] !== undefined) { setter.call(doc, String(info[key])); } }
      put('title', doc.setTitle); put('author', doc.setAuthor); put('subject', doc.setSubject);
      put('creator', doc.setCreator); put('producer', doc.setProducer);
      if (info.keywords != null) { doc.setKeywords(String(info.keywords).split(',').map(function (k) { return k.trim(); }).filter(Boolean)); }
      doc.setModificationDate(new Date());
      return save(doc);
    });
  }

  /** Removes the Info dictionary entries and the XMP packet. Page content, links and forms stay. */
  function stripMetadata(bytes) {
    return load(bytes).then(function (doc) {
      var info = doc.context.lookup(doc.context.trailerInfo.Info);
      if (info && info.keys) { info.keys().forEach(function (k) { info.delete(k); }); }
      doc.catalog.delete(PDFLib.PDFName.of('Metadata'));
      return doc.save({useObjectStreams: true, updateFieldAppearances: false});
    });
  }

  function info(bytes) {
    return load(bytes).then(function (doc) {
      var head = String.fromCharCode.apply(null, Array.prototype.slice.call(bytes, 0, 8)), m = /%PDF-(\d\.\d)/.exec(head);
      var fields = 0;
      try { fields = doc.getForm().getFields().length; } catch (e) { fields = 0; }
      return {
        pages: doc.getPageCount(), version: m ? m[1] : '', bytes: bytes.length, formFields: fields,
        sizes: doc.getPages().map(function (p) { var v = visual(p); return [Math.round(v.w / MM * 10) / 10, Math.round(v.h / MM * 10) / 10]; }),
        title: doc.getTitle() || '', author: doc.getAuthor() || '', subject: doc.getSubject() || '', keywords: doc.getKeywords() || '',
        creator: doc.getCreator() || '', producer: doc.getProducer() || '',
        created: doc.getCreationDate() ? doc.getCreationDate().toISOString() : '', modified: doc.getModificationDate() ? doc.getModificationDate().toISOString() : ''
      };
    });
  }

  function flatten(bytes) {
    return load(bytes).then(function (doc) {
      try { doc.getForm().flatten(); } catch (e) { /* a file without a form has nothing to flatten */ }
      return save(doc);
    });
  }

  /** Field kind by class: the minified bundle has no usable constructor names. */
  function fieldType(f) {
    var P = PDFLib;
    if (f instanceof P.PDFTextField) { return 'TextField'; }
    if (f instanceof P.PDFCheckBox) { return 'CheckBox'; }
    if (f instanceof P.PDFDropdown) { return 'Dropdown'; }
    if (f instanceof P.PDFOptionList) { return 'OptionList'; }
    if (f instanceof P.PDFRadioGroup) { return 'RadioGroup'; }
    return 'Other';
  }

  /** Form fields as [{name, type, options, value}] for building a fill-out form. */
  function formFields(bytes) {
    return load(bytes).then(function (doc) {
      return doc.getForm().getFields().map(function (f) {
        var type = fieldType(f), value = '', options = [];
        try {
          if (type === 'TextField') { value = f.getText() || ''; }
          else if (type === 'CheckBox') { value = f.isChecked(); }
          else if (type === 'Dropdown' || type === 'OptionList') { options = f.getOptions(); value = (f.getSelected() || [])[0] || ''; }
          else if (type === 'RadioGroup') { options = f.getOptions(); value = f.getSelected() || ''; }
        } catch (e) { /* unreadable field: shown empty */ }
        return {name: f.getName(), type: type, options: options, value: value};
      });
    });
  }

  function fillForm(bytes, values, flattenAfter) {
    return load(bytes).then(function (doc) {
      var form = doc.getForm();
      form.getFields().forEach(function (f) {
        var name = f.getName(), type = fieldType(f);
        if (!Object.prototype.hasOwnProperty.call(values, name)) { return; }
        var v = values[name];
        if (type === 'TextField') { f.setText(String(v)); }
        else if (type === 'CheckBox') { if (v) { f.check(); } else { f.uncheck(); } }
        else if (type === 'Dropdown' || type === 'OptionList' || type === 'RadioGroup') { if (v !== '' && v != null) { f.select(String(v)); } }
      });
      if (flattenAfter) { form.flatten(); }
      return save(doc);
    });
  }

  /** cols x rows source pages per sheet, in reading order. */
  function nUp(bytes, opts) {
    var cols = Math.max(1, Math.floor(+opts.cols || 2)), rows = Math.max(1, Math.floor(+opts.rows || 1)), per = cols * rows;
    return load(bytes).then(function (doc) {
      return PDFDocument.create().then(function (out) {
        var pages = doc.getPages();
        return out.embedPages(pages).then(function (embs) {
          var like = visual(pages[0]), dims = orient(paperSize(opts.size, opts.width, opts.height, like), opts.orientation || (cols > rows ? 'landscape' : 'auto'), like);
          var W = dims[0] * MM, H = dims[1] * MM, margin = Math.max(0, opts.margin == null ? 8 : +opts.margin) * MM, gap = Math.max(0, opts.gap == null ? 4 : +opts.gap) * MM;
          var cw = (W - 2 * margin - gap * (cols - 1)) / cols, ch = (H - 2 * margin - gap * (rows - 1)) / rows;
          for (var s = 0; s < pages.length; s += per) {
            var sheet = out.addPage([W, H]);
            for (var k = 0; k < per && s + k < pages.length; k++) {
              var v = visual(pages[s + k]), sc = Math.min(cw / v.w, ch / v.h), col = k % cols, row = Math.floor(k / cols);
              var X = margin + col * (cw + gap) + (cw - v.w * sc) / 2, Y = H - margin - (row + 1) * ch - row * gap + (ch - v.h * sc) / 2;
              drawBaked(sheet, embs[s + k], v, X, Y, sc);
              if (opts.border) { sheet.drawRectangle({x: X, y: Y, width: v.w * sc, height: v.h * sc, borderWidth: 0.5, borderColor: rgb(0.6, 0.6, 0.6)}); }
            }
          }
          return save(out);
        });
      });
    });
  }

  /** Two pages per landscape sheet, imposed so the printed sheets fold into a booklet (pads to a multiple of 4). */
  function booklet(bytes, opts) {
    return load(bytes).then(function (doc) {
      return PDFDocument.create().then(function (out) {
        var pages = doc.getPages(), n = pages.length, total = Math.ceil(n / 4) * 4;
        return out.embedPages(pages).then(function (embs) {
          var like = visual(pages[0]), dims = paperSize((opts && opts.size) || 'Same', opts && opts.width, opts && opts.height, like);
          var pw = dims[0] * MM, ph = dims[1] * MM, W = pw * 2, H = ph;
          function at(idx) { return idx < n ? idx : -1; }
          for (var i = 0; i < total / 4; i++) {
            [[total - 1 - 2 * i, 2 * i], [2 * i + 1, total - 2 - 2 * i]].forEach(function (pair) {
              var sheet = out.addPage([W, H]);
              pair.forEach(function (pi, side) {
                var idx = at(pi); if (idx < 0) { return; }
                var v = visual(pages[idx]), sc = Math.min(pw / v.w, ph / v.h);
                drawBaked(sheet, embs[idx], v, side * pw + (pw - v.w * sc) / 2, (ph - v.h * sc) / 2, sc);
              });
            });
          }
          return save(out);
        });
      });
    });
  }

  /** Splits every page into two pages: "vertical" cuts left|right, "horizontal" cuts top|bottom. */
  function halve(bytes, opts) {
    return load(bytes).then(function (doc) {
      return PDFDocument.create().then(function (out) {
        var pages = doc.getPages();
        return out.embedPages(pages).then(function (embs) {
          pages.forEach(function (p, i) {
            var v = visual(p), vertical = !opts || opts.direction !== 'horizontal';
            var parts = vertical ? [[0, 0, v.w / 2, v.h], [v.w / 2, 0, v.w / 2, v.h]] : [[0, v.h / 2, v.w, v.h / 2], [0, 0, v.w, v.h / 2]];
            if (opts && opts.rightFirst) { parts.reverse(); }
            parts.forEach(function (r) {
              var np = out.addPage([r[2], r[3]]);
              drawBaked(np, embs[i], v, -r[0], -r[1], 1);
            });
          });
          return save(out);
        });
      });
    });
  }

  /** Enlarges each page across cols x rows sheets of paper so it can be printed and pasted together. */
  function poster(bytes, opts) {
    var cols = Math.max(1, Math.floor(+opts.cols || 2)), rows = Math.max(1, Math.floor(+opts.rows || 2));
    return load(bytes).then(function (doc) {
      return PDFDocument.create().then(function (out) {
        var pages = doc.getPages(), dims0 = paperSize(opts.size || 'A4'), overlap = Math.max(0, +opts.overlap || 0) * MM;
        return out.embedPages(pages).then(function (embs) {
          pages.forEach(function (p, i) {
            var v = visual(p), dims = orient(dims0, opts.orientation || 'auto', v), W = dims[0] * MM, H = dims[1] * MM;
            var tw = W - overlap, th = H - overlap;
            var s = Math.min((cols * tw + overlap) / v.w, (rows * th + overlap) / v.h);
            var totalH = v.h * s;
            for (var r = 0; r < rows; r++) {
              for (var c = 0; c < cols; c++) {
                var sheet = out.addPage([W, H]);
                drawBaked(sheet, embs[i], v, -c * tw, -(totalH - H - r * th), s);
                if (opts.cutMarks) { sheet.drawRectangle({x: 0.5, y: 0.5, width: W - 1, height: H - 1, borderWidth: 0.4, borderColor: rgb(0.7, 0.7, 0.7)}); }
              }
            }
          });
          return save(out);
        });
      });
    });
  }

  /** Puts the pages of `over` on top of (or under) the pages of `base`. repeat reuses the overlay's last page. */
  function overlay(baseBytes, overBytes, opts) {
    return Promise.all([load(baseBytes), load(overBytes)]).then(function (docs) {
      var base = docs[0], over = docs[1];
      return PDFDocument.create().then(function (out) {
        return Promise.all([out.embedPages(base.getPages()), out.embedPages(over.getPages())]).then(function (e) {
          var under = opts && opts.mode === 'under', repeat = opts && opts.repeat;
          base.getPages().forEach(function (p, i) {
            var v = visual(p), np = out.addPage([v.w, v.h]), oi = repeat ? i % over.getPageCount() : i;
            var o = oi < over.getPageCount() ? visual(over.getPages()[oi]) : null;
            function drawOver() {
              if (!o) { return; }
              var s = Math.min(v.w / o.w, v.h / o.h);
              drawBaked(np, e[1][oi], o, (v.w - o.w * s) / 2, (v.h - o.h * s) / 2, s);
            }
            if (under) { drawOver(); }
            drawBaked(np, e[0][i], v, 0, 0, 1);
            if (!under) { drawOver(); }
          });
          return save(out);
        });
      });
    });
  }

  /** Places a PNG or JPEG (signature, stamp, logo) on a page. x and y are fractions (0-1) of the visual page for its centre. */
  function stampImage(bytes, imageBytes, opts) {
    return load(bytes).then(function (doc) {
      var isPng = imageBytes[0] === 0x89 && imageBytes[1] === 0x50;
      var embed = isPng ? doc.embedPng(imageBytes) : doc.embedJpg(imageBytes);
      return embed.then(function (img) {
        var pages = doc.getPages();
        parseRanges(opts.pages || '1', pages.length).forEach(function (i) {
          var page = pages[i], v = visual(page), w = Math.max(5, +opts.width || 40) * MM, h = w * img.height / img.width;
          var cx = (opts.x == null ? 0.7 : +opts.x) * v.w, cy = (opts.y == null ? 0.15 : +opts.y) * v.h;
          var p = rawPoint(page, cx - w / 2, cy - h / 2);
          page.drawImage(img, {x: p[0], y: p[1], width: w, height: h, rotate: degrees(v.rot), opacity: opts.opacity == null ? 1 : +opts.opacity});
        });
        return save(doc);
      });
    });
  }

  /** Bookmarks from lines "Title | page"; two leading spaces per level of nesting. */
  function setBookmarks(bytes, text) {
    return load(bytes).then(function (doc) {
      var ctx = doc.context, N = PDFLib.PDFName, pages = doc.getPages(), items = [];
      String(text || '').split('\n').forEach(function (line) {
        if (!line.trim()) { return; }
        var m = /^(\s*)(.*?)\s*\|\s*(\d+)\s*$/.exec(line);
        if (!m) { throw fail('Each line must look like "Chapter 1 | 3".'); }
        var page = +m[3];
        if (page < 1 || page > pages.length) { throw fail('Page ' + page + ' does not exist.'); }
        items.push({level: Math.floor(m[1].replace(/\t/g, '  ').length / 2), title: m[2], page: page - 1, ref: ctx.nextRef(), kids: []});
      });
      var root = {kids: [], ref: ctx.nextRef()}, stack = [root];
      items.forEach(function (it) {
        while (stack.length > it.level + 1) { stack.pop(); }
        var parent = stack[stack.length - 1]; it.parent = parent; parent.kids.push(it); stack.push(it);
      });
      function build(node) {
        node.kids.forEach(function (k, i) {
          var d = {Title: PDFLib.PDFHexString.fromText(k.title), Parent: node.ref, Dest: ctx.obj([pages[k.page].ref, N.of('Fit')])};
          if (i > 0) { d.Prev = node.kids[i - 1].ref; }
          if (i < node.kids.length - 1) { d.Next = node.kids[i + 1].ref; }
          if (k.kids.length) { d.First = k.kids[0].ref; d.Last = k.kids[k.kids.length - 1].ref; d.Count = k.kids.length; }
          ctx.assign(k.ref, ctx.obj(d)); build(k);
        });
      }
      if (!items.length) { doc.catalog.delete(N.of('Outlines')); return save(doc); }
      build(root);
      ctx.assign(root.ref, ctx.obj({Type: 'Outlines', First: root.kids[0].ref, Last: root.kids[root.kids.length - 1].ref, Count: items.length}));
      doc.catalog.set(N.of('Outlines'), root.ref);
      return save(doc);
    });
  }

  var CRC = null;
  function crc32(buf) {
    if (!CRC) { CRC = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) { c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; } CRC[n] = c >>> 0; } }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < buf.length; i++) { crc = CRC[(crc ^ buf[i]) & 255] ^ (crc >>> 8); }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function chunk(type, data) {
    var out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length); for (var i = 0; i < 4; i++) { out[4 + i] = type.charCodeAt(i); }
    out.set(data, 8); dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length))); return out;
  }
  /** PNG from deflated scanlines that already carry PNG filter bytes (PDF predictor 10-15) or from raw rows. */
  function png(w, h, channels, zlibData) {
    var ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
    dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = channels === 1 ? 0 : 2; var sig = [137, 80, 78, 71, 13, 10, 26, 10];
    var parts = [new Uint8Array(sig), chunk('IHDR', ihdr), chunk('IDAT', zlibData), chunk('IEND', new Uint8Array(0))], len = 0;
    parts.forEach(function (p) { len += p.length; });
    var out = new Uint8Array(len), at = 0; parts.forEach(function (p) { out.set(p, at); at += p.length; }); return out;
  }

  /** JPEG images as-is, 8-bit grey or RGB Flate images as PNG. Others (indexed, CMYK, JBIG2...) are counted in skipped. */
  function extractImages(bytes, baseName) {
    return load(bytes).then(function (doc) {
      var N = PDFLib.PDFName, found = [], skipped = 0, base = stem(baseName);
      doc.context.enumerateIndirectObjects().forEach(function (pair) {
        var obj = pair[1];
        if (!obj || !obj.dict || !obj.contents) { return; }
        var d = obj.dict, sub = d.get(N.of('Subtype'));
        if (!sub || String(sub) !== '/Image') { return; }
        var filter = d.get(N.of('Filter')), fname = filter && (filter.asArray ? String(filter.asArray()[0]) : String(filter));
        var w = d.get(N.of('Width')).asNumber(), h = d.get(N.of('Height')).asNumber();
        var cs = d.get(N.of('ColorSpace')), csName = cs && String(cs), bpc = d.get(N.of('BitsPerComponent'));
        if (filter && filter.asArray && filter.asArray().length > 1) { skipped++; return; }
        if (fname === '/DCTDecode') { found.push({ext: 'jpg', bytes: obj.contents}); return; }
        var channels = csName === '/DeviceRGB' ? 3 : csName === '/DeviceGray' ? 1 : 0;
        var parms = d.get(N.of('DecodeParms')), predictor = 0;
        if (parms && parms.get) { var pr = parms.get(N.of('Predictor')); predictor = pr ? pr.asNumber() : 0; }
        if (fname === '/FlateDecode' && channels && bpc && bpc.asNumber() === 8 && !d.get(N.of('SMask'))) {
          if (predictor >= 10) { found.push({ext: 'png', bytes: png(w, h, channels, obj.contents)}); return; }
          if (!predictor || predictor === 1) {
            try {
              var raw = fflate.unzlibSync(obj.contents), rows = new Uint8Array(h * (w * channels + 1));
              for (var y = 0; y < h; y++) { rows.set(raw.subarray(y * w * channels, (y + 1) * w * channels), y * (w * channels + 1) + 1); }
              found.push({ext: 'png', bytes: png(w, h, channels, fflate.zlibSync(rows))}); return;
            } catch (e) { skipped++; return; }
          }
        }
        skipped++;
      });
      return {images: found.map(function (f, i) { return {name: base + '_image' + String(i + 1).padStart(2, '0') + '.' + f.ext, bytes: f.bytes}; }), skipped: skipped};
    });
  }

  /** The files as one zip when there are several. */
  function zip(files) {
    var map = {}; files.forEach(function (f) { map[f.name] = [f.bytes, {level: 0}]; });
    return fflate.zipSync(map);
  }

  return {
    PAPER: PAPER, MM: MM, parseRanges: parseRanges, merge: merge, split: split, pick: pick, remove: remove, reverse: reverse,
    rotate: rotate, crop: crop, resize: resize, watermark: watermark, pageNumbers: pageNumbers, setInfo: setInfo,
    stripMetadata: stripMetadata, info: info, flatten: flatten, formFields: formFields, fillForm: fillForm, nUp: nUp,
    booklet: booklet, halve: halve, poster: poster, overlay: overlay, stampImage: stampImage, setBookmarks: setBookmarks,
    extractImages: extractImages, needsUnicode: needsUnicode, zip: zip, visual: visual
  };
});
