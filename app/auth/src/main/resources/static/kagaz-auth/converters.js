/**
 * Browser-side converters: HEIC to JPG/PNG/PDF, PDF to SVG, PDF to ODS and UDF to PDF. Files never
 * leave the page. Shared by the app pages and the offline Studio site.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./xmlmini.js'), require('./vendor/pdf-lib.min.js'), require('./vendor/fflate.js'), require('./vendor/fontkit.umd.min.js'));
  } else {
    root.KagazConvert = factory(root.KagazXml, root.PDFLib, root.fflate, root.fontkit);
  }
})(typeof self !== 'undefined' ? self : this, function (Xml, PDFLib, fflate, fontkit) {
  function latin(s) { return String(s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/€/g, 'EUR').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?'); }

  /** Text of a .udf (Universal Document Format) container: its content.xml CDATA. Throws if it is not a UDF. */
  function udfText(bytes) {
    var files;
    try { files = fflate.unzipSync(bytes, {filter: function (f) { return f.name === 'content.xml'; }}); } catch (e) { throw new Error('This is not a UDF file (it is not a zip archive).'); }
    if (!files['content.xml']) { throw new Error('This is not a UDF file: content.xml is missing.'); }
    var root = Xml.parse(new TextDecoder('utf-8').decode(files['content.xml']));
    if (root.name !== 'template') { throw new Error('This is not a UDF file: unexpected content.xml root <' + root.name + '>.'); }
    var content = Xml.find(root, 'content');
    return content ? content.text.replace(/\r\n?/g, '\n') : '';
  }

  /**
   * A4 text PDF of plain text, wrapped to the page. With fontBytes (a TrueType font) letters the
   * font covers are kept; without it text is limited to Latin-1 and other letters become ?.
   * Resolves to Uint8Array.
   */
  function textToPdf(text, title, fontBytes) {
    var P = PDFLib;
    return P.PDFDocument.create().then(function (doc) {
      if (fontBytes) { doc.registerFontkit(fontkit); }
      var embedded = fontBytes ? doc.embedFont(fontBytes, {subset: false}) : doc.embedFont(P.StandardFonts.Helvetica);
      return embedded.then(function (font) {
        var W = 595, H = 842, M = 56, size = 11, lh = 15, page = doc.addPage([W, H]), y = H - M;
        if (title) { doc.setTitle(title); }
        var prepared = fontBytes ? String(text).replace(/[\u0000-\u0008\u000B-\u001F]/g, '').replace(/\t/g, '    ') : latin(text);
        prepared.split('\n').forEach(function (para) {
          var line = '', words = para.split(/\s+/).filter(Boolean);
          function emit(l) {
            if (y < M) { page = doc.addPage([W, H]); y = H - M; }
            if (l) { page.drawText(l, {x: M, y: y, size: size, font: font}); }
            y -= lh;
          }
          if (!words.length) { emit(''); return; }
          words.forEach(function (w) {
            var t = line ? line + ' ' + w : w;
            if (line && font.widthOfTextAtSize(t, size) > W - 2 * M) { emit(line); line = w; } else { line = t; }
          });
          emit(line);
        });
        return doc.save();
      });
    });
  }

  function udfToPdf(bytes, name, fontBytes) { return textToPdf(udfText(bytes), name, fontBytes); }

  /** One JPEG or PNG per page. The page is widthMm x heightMm when given, else the image's pixel size. Resolves to Uint8Array. */
  function imagesToPdf(images) {
    var P = PDFLib;
    return P.PDFDocument.create().then(function (doc) {
      return images.reduce(function (chain, img) {
        return chain.then(function () {
          return (img.type === 'png' ? doc.embedPng(img.bytes) : doc.embedJpg(img.bytes)).then(function (e) {
            var w = img.widthMm ? img.widthMm * 72 / 25.4 : e.width, h = img.heightMm ? img.heightMm * 72 / 25.4 : e.height;
            var page = doc.addPage([w, h]); page.drawImage(e, {x: 0, y: 0, width: w, height: h});
          });
        });
      }, Promise.resolve()).then(function () { return doc.save(); });
    });
  }

  /**
   * Rows of cells from positioned text items [{str, x, y}]: items within rowTolerance of each
   * other vertically share a row, and a horizontal gap wider than gap starts a new cell.
   */
  function textToRows(items, rowTolerance, gap) {
    var tol = rowTolerance || 3, g = gap || 12;
    var sorted = items.filter(function (i) { return i.str.trim() !== ''; }).sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var rows = [];
    sorted.forEach(function (it) {
      var row = rows[rows.length - 1];
      if (row && Math.abs(row.y - it.y) <= tol) { row.items.push(it); } else { rows.push({y: it.y, items: [it]}); }
    });
    return rows.map(function (row) {
      row.items.sort(function (a, b) { return a.x - b.x; });
      var cells = [], cur = null;
      row.items.forEach(function (it) {
        if (cur && it.x - cur.end <= g) { cur.text += (it.x - cur.end > 1 ? ' ' : '') + it.str.trim(); cur.end = it.x + it.w; }
        else { cur = {text: it.str.trim(), x: it.x, end: it.x + it.w}; cells.push(cur); }
      });
      return cells;
    });
  }

  /**
   * Place cells into columns. A cell joins the column whose horizontal span it overlaps most, so
   * right-aligned numbers share a column with their left-aligned header.
   */
  function alignColumns(rows) {
    var cols = [];
    rows.forEach(function (r) {
      r.forEach(function (c) {
        var best = null, bestOverlap = 0;
        cols.forEach(function (col) {
          var overlap = Math.min(col.end, c.end) - Math.max(col.start, c.x);
          if (overlap > bestOverlap) { bestOverlap = overlap; best = col; }
        });
        if (best) { best.start = Math.min(best.start, c.x); best.end = Math.max(best.end, c.end); c.col = best; } else { c.col = {start: c.x, end: c.end}; cols.push(c.col); }
      });
    });
    cols.sort(function (a, b) { return a.start - b.start; });
    return rows.map(function (r) {
      var out = new Array(cols.length).fill('');
      r.forEach(function (c) { var idx = cols.indexOf(c.col); out[idx] = out[idx] ? out[idx] + ' ' + c.text : c.text; });
      return out;
    });
  }

  function cellXml(v) {
    var s = String(v);
    if (/^-?\d+([.,]\d+)?$/.test(s.replace(/\s/g, '')) && !/^0\d/.test(s)) {
      var n = s.replace(/\s/g, '').replace(',', '.');
      return '<table:table-cell office:value-type="float" office:value="' + n + '"><text:p>' + Xml.escape(s) + '</text:p></table:table-cell>';
    }
    return s === '' ? '<table:table-cell/>' : '<table:table-cell office:value-type="string"><text:p>' + Xml.escape(s) + '</text:p></table:table-cell>';
  }

  /** OpenDocument spreadsheet bytes from sheets [{name, rows: string[][]}]. */
  function buildOds(sheets) {
    var enc = new TextEncoder();
    var body = sheets.map(function (sh, i) {
      return '<table:table table:name="' + Xml.escape(sh.name || 'Sheet' + (i + 1)) + '">' + sh.rows.map(function (r) { return '<table:table-row>' + r.map(cellXml).join('') + '</table:table-row>'; }).join('') + '</table:table>';
    }).join('');
    var content = '<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:body><office:spreadsheet>' + body + '</office:spreadsheet></office:body></office:document-content>';
    var manifest = '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>';
    return fflate.zipSync({
      mimetype: [enc.encode('application/vnd.oasis.opendocument.spreadsheet'), {level: 0}],
      'META-INF/manifest.xml': enc.encode(manifest),
      'content.xml': enc.encode(content)
    });
  }

  return {udfText: udfText, udfToPdf: udfToPdf, textToPdf: textToPdf, imagesToPdf: imagesToPdf, textToRows: textToRows, alignColumns: alignColumns, buildOds: buildOds};
});
