/**
 * Basic OFD (GB/T 33190, the Chinese open fixed-layout format) reader that draws pages to canvases
 * for PDF export. Handles page size, template pages, text with per-glyph spacing in both
 * directions, paths (lines, curves, fills, strokes), object transforms and embedded images the
 * browser can decode (JPEG, PNG, BMP; not JBIG2). Seal pictures are drawn where their stamp is placed (signatures are not verified). Not handled: annotations, clipping,
 * gradients and patterns, and embedded fonts, so text uses whichever system font matches by name.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./xmlmini.js'), require('./vendor/fflate.js'));
  } else {
    root.KagazOfd = factory(root.KagazXml, root.fflate);
  }
})(typeof self !== 'undefined' ? self : this, function (Xml, fflate) {
  var FONT_FALLBACK = "'Noto Sans CJK SC','Microsoft YaHei','PingFang SC','SimSun','Songti SC',sans-serif";

  function numbers(s) { return String(s || '').trim().split(/\s+/).filter(Boolean).map(Number); }
  function box(s) { var n = numbers(s); return n.length === 4 && n.every(function (v) { return !isNaN(v); }) ? n : null; }
  function colour(node, name, fallback) {
    var c = Xml.find(node, name), v = c ? numbers(c.attrs.Value) : null;
    return v && v.length >= 3 ? 'rgb(' + v.slice(0, 3).map(function (x) { return Math.max(0, Math.min(255, x | 0)); }).join(',') + ')' : fallback;
  }
  function join(dir, rel) {
    var parts = (rel.charAt(0) === '/' ? rel.slice(1) : (dir ? dir + '/' : '') + rel).split('/'), out = [];
    parts.forEach(function (p) { if (p === '..') { out.pop(); } else if (p !== '.' && p !== '') { out.push(p); } });
    return out.join('/');
  }
  function dirOf(path) { var i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i); }

  /** Glyph advances from a DeltaX attribute: plain numbers, or "g count delta" runs. */
  function advances(deltaX, count) {
    var tokens = String(deltaX || '').trim().split(/\s+/).filter(Boolean), out = [];
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i] === 'g') { var n = Number(tokens[i + 1]), d = Number(tokens[i + 2]); for (var k = 0; k < n; k++) { out.push(d); } i += 2; }
      else { out.push(Number(tokens[i])); }
    }
    return out.length >= count - 1 ? out : null;
  }

  function ctmOf(node) { var m = numbers(node.attrs.CTM); return m.length === 6 && m.every(function (v) { return !isNaN(v); }) ? m : null; }

  function parseObjects(layer) {
    var objs = [];
    layer.children.forEach(function (n) {
      var b = box(n.attrs.Boundary);
      if (n.name === 'TextObject' && b) {
        objs.push({type: 'text', box: b, ctm: ctmOf(n), font: n.attrs.Font, size: Number(n.attrs.Size) || 3.5, weight: Number(n.attrs.Weight) || 400, italic: n.attrs.Italic === 'true',
          fill: colour(n, 'FillColor', 'rgb(0,0,0)'),
          codes: Xml.all(n, 'TextCode').map(function (t) { return {x: Number(t.attrs.X) || 0, y: Number(t.attrs.Y) || 0, deltaX: t.attrs.DeltaX, deltaY: t.attrs.DeltaY, text: t.text}; })});
      } else if (n.name === 'PathObject' && b) {
        objs.push({type: 'path', box: b, ctm: ctmOf(n), lineWidth: Number(n.attrs.LineWidth) || 0.353, stroke: n.attrs.Stroke !== 'false', fillIt: n.attrs.Fill === 'true',
          strokeColor: colour(n, 'StrokeColor', 'rgb(0,0,0)'), fillColor: colour(n, 'FillColor', 'rgb(0,0,0)'), data: Xml.text(n, 'AbbreviatedData')});
      } else if (n.name === 'ImageObject' && b) {
        objs.push({type: 'image', box: b, ctm: ctmOf(n), resource: n.attrs.ResourceID});
      } else if (n.name === 'Layer' || n.name === 'PageBlock' || n.name === 'CompositeObject') {
        objs = objs.concat(parseObjects(n));
      }
    });
    return objs;
  }

  /** The picture inside a seal (.esl is ASN.1 around an embedded PNG or JPEG). Null when none is found. */
  function sealPicture(d) {
    function find(sig, from) { outer: for (var i = from || 0; i <= d.length - sig.length; i++) { for (var j = 0; j < sig.length; j++) { if (d[i + j] !== sig[j]) { continue outer; } } return i; } return -1; }
    var png = find([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    if (png >= 0) { var end = find([0x49, 0x45, 0x4E, 0x44], png); if (end >= 0) { return d.subarray(png, end + 8); } }
    var jpg = find([0xFF, 0xD8, 0xFF]);
    if (jpg >= 0) { for (var k = d.length - 2; k > jpg; k--) { if (d[k] === 0xFF && d[k + 1] === 0xD9) { return d.subarray(jpg, k + 2); } } }
    return null;
  }

  /** Draws each signature's seal picture where its StampAnnot says (Signs/Signatures.xml). Signatures are not verified. */
  function addSeals(pages, images, has, get, text) {
    var index = 'Doc_0/Signs/Signatures.xml';
    if (!has(index)) { return; }
    var n = 0;
    try {
      Xml.all(Xml.parse(text(index)), 'Signature').forEach(function (sig) {
        var loc = String(sig.attrs.BaseLoc || '').replace(/^\//, '');
        if (!has(loc)) { return; }
        var doc = Xml.parse(text(loc)), seal = Xml.text(doc, 'SignedInfo/Seal/BaseLoc').trim().replace(/^\//, '');
        if (!seal || !has(seal)) { return; }
        var pic = sealPicture(get(seal));
        if (!pic) { return; }
        Xml.all(Xml.find(doc, 'SignedInfo'), 'StampAnnot').forEach(function (a) {
          var b = box(a.attrs.Boundary);
          pages.forEach(function (pg) {
            if (b && String(pg.id) === String(a.attrs.PageRef)) {
              var key = 'seal:' + (n++); images[key] = pic;
              pg.objects.push({type: 'image', box: b, ctm: null, resource: key});
            }
          });
        });
      });
    } catch (e) { /* a malformed signature part must not stop the page content converting */ }
  }

  /**
   * Text runs of a page for an invisible text layer: [{text, x, y, size, width}] in millimetres,
   * x from the left and y of the baseline from the top. Rotated text is placed unrotated.
   */
  function textRuns(page) {
    var runs = [];
    page.objects.forEach(function (o) {
      if (o.type !== 'text') { return; }
      var m = o.ctm || [1, 0, 0, 1, 0, 0];
      o.codes.forEach(function (c) {
        var chars = Array.from(c.text || ''); if (!chars.length) { return; }
        var dx = advances(c.deltaX, chars.length), width = 0;
        if (dx) { for (var i = 0; i < chars.length - 1; i++) { width += i < dx.length ? dx[i] : 0; } width += o.size; } else { width = chars.length * o.size; }
        runs.push({text: c.text, x: o.box[0] + m[0] * c.x + m[2] * c.y + m[4], y: o.box[1] + m[1] * c.x + m[3] * c.y + m[5], size: o.size * Math.abs(m[3] || 1), width: width * Math.abs(m[0] || 1)});
      });
    });
    return runs;
  }

  /** Reads an OFD package. Returns {pages: [{width, height, objects}], images: {id: Uint8Array}, fonts: {id: name}} in millimetres. */
  function parse(bytes) {
    var files;
    try { files = fflate.unzipSync(bytes); } catch (e) { throw new Error('This is not an OFD file (it is not a zip archive).'); }
    var lower = {};
    Object.keys(files).forEach(function (name) { lower[name.toLowerCase()] = name; });
    function has(p) { return !!(files[p] || lower[p.toLowerCase()]); }
    function get(p) { return files[p] || files[lower[p.toLowerCase()]]; }
    function text(p) { var f = get(p); if (!f) { throw new Error('OFD package is missing ' + p + '.'); } return new TextDecoder('utf-8').decode(f); }
    if (!has('OFD.xml')) { throw new Error('This is not an OFD file: OFD.xml is missing.'); }
    var docRoot = Xml.text(Xml.parse(text('OFD.xml')), 'DocBody/DocRoot');
    if (!docRoot) { throw new Error('OFD.xml does not name a document.'); }
    var docDir = dirOf(docRoot), doc = Xml.parse(text(docRoot)), common = Xml.find(doc, 'CommonData');
    var defaultBox = box(Xml.text(common, 'PageArea/PhysicalBox')) || [0, 0, 210, 297];
    var fonts = {}, images = {};
    function readRes(relPath) {
      if (!relPath) { return; }
      var path = join(docDir, relPath), res;
      if (!has(path)) { return; }
      res = Xml.parse(text(path));
      var base = join(dirOf(path), res.attrs.BaseLoc || '');
      Xml.all(Xml.find(res, 'Fonts'), 'Font').forEach(function (f) { fonts[f.attrs.ID] = f.attrs.FamilyName || f.attrs.FontName || ''; });
      Xml.all(Xml.find(res, 'MultiMedias'), 'MultiMedia').forEach(function (m) {
        var file = Xml.text(m, 'MediaFile'), full = file ? join(base, file) : '';
        if (m.attrs.Type === 'Image' && has(full)) { images[m.attrs.ID] = get(full); }
      });
    }
    Xml.all(common, 'PublicRes').forEach(function (r) { readRes(r.text.trim()); });
    Xml.all(common, 'DocumentRes').forEach(function (r) { readRes(r.text.trim()); });
    function layersOf(content) {
      var objects = [];
      Xml.all(Xml.find(content, 'Content'), 'Layer').forEach(function (layer) { objects = objects.concat(parseObjects(layer)); });
      return objects;
    }
    var templates = {};
    Xml.all(common, 'TemplatePage').forEach(function (t) {
      var path = join(docDir, t.attrs.BaseLoc || '');
      if (has(path)) { templates[t.attrs.ID] = layersOf(Xml.parse(text(path))); }
    });
    var pages = Xml.all(Xml.find(doc, 'Pages'), 'Page').map(function (p) {
      var loc = join(docDir, p.attrs.BaseLoc || ''), page = Xml.parse(text(loc)), b = box(Xml.text(page, 'Area/PhysicalBox')) || defaultBox;
      var below = [], above = [];
      Xml.all(page, 'Template').forEach(function (t) {
        var objs = templates[t.attrs.TemplateID] || [];
        if (t.attrs.ZOrder === 'Foreground') { above = above.concat(objs); } else { below = below.concat(objs); }
      });
      return {id: p.attrs.ID, width: b[2], height: b[3], objects: below.concat(layersOf(page), above)};
    });
    addSeals(pages, images, has, get, text);
    if (!pages.length) { throw new Error('This OFD file has no pages.'); }
    return {pages: pages, images: images, fonts: fonts};
  }

  /** Moves the context into an object's own space (millimetres): origin at its boundary, then its CTM. */
  function enter(ctx, o, k) {
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.translate(o.box[0], o.box[1]);
    if (o.ctm) { ctx.transform(o.ctm[0], o.ctm[1], o.ctm[2], o.ctm[3], o.ctm[4], o.ctm[5]); }
  }

  function drawPath(ctx, o) {
    var t = String(o.data).trim().split(/\s+/), i = 0;
    ctx.beginPath();
    while (i < t.length) {
      var c = t[i++];
      if (c === 'M' || c === 'S') { ctx.moveTo(Number(t[i]), Number(t[i + 1])); i += 2; }
      else if (c === 'L') { ctx.lineTo(Number(t[i]), Number(t[i + 1])); i += 2; }
      else if (c === 'B') { ctx.bezierCurveTo(Number(t[i]), Number(t[i + 1]), Number(t[i + 2]), Number(t[i + 3]), Number(t[i + 4]), Number(t[i + 5])); i += 6; }
      else if (c === 'Q') { ctx.quadraticCurveTo(Number(t[i]), Number(t[i + 1]), Number(t[i + 2]), Number(t[i + 3])); i += 4; }
      else if (c === 'A') { i += 7; }
      else if (c === 'C') { ctx.closePath(); }
    }
    if (o.fillIt) { ctx.fillStyle = o.fillColor; ctx.fill(); }
    if (o.stroke) { ctx.strokeStyle = o.strokeColor; ctx.lineWidth = o.lineWidth; ctx.stroke(); }
  }

  function drawText(ctx, o, model) {
    var family = model.fonts[o.font] ? "'" + model.fonts[o.font].replace(/'/g, '') + "'," + FONT_FALLBACK : FONT_FALLBACK;
    ctx.font = (o.italic ? 'italic ' : '') + (o.weight >= 600 ? 'bold ' : '') + o.size + 'px ' + family; ctx.fillStyle = o.fill; ctx.textBaseline = 'alphabetic';
    o.codes.forEach(function (c) {
      var chars = Array.from(c.text), dx = advances(c.deltaX, chars.length), dy = advances(c.deltaY, chars.length), x = c.x, y = c.y;
      if (!dx && !dy) { ctx.fillText(c.text, x, y); return; }
      chars.forEach(function (ch, i) {
        ctx.fillText(ch, x, y);
        x += dx && i < dx.length ? dx[i] : 0; y += dy && i < dy.length ? dy[i] : 0;
      });
    });
  }

  /** Draws one parsed page to a new canvas at the given dpi. Resolves to the canvas. */
  function renderPage(model, page, dpi) {
    var k = (dpi || 150) / 25.4, canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(page.width * k)); canvas.height = Math.max(1, Math.round(page.height * k));
    var ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    var chain = Promise.resolve();
    page.objects.forEach(function (o) {
      chain = chain.then(function () {
        if (o.type === 'image') {
          var data = model.images[o.resource];
          if (!data) { return null; }
          return createImageBitmap(new Blob([data])).then(function (bmp) {
            enter(ctx, o, k);
            if (o.ctm) { ctx.drawImage(bmp, 0, 0, 1, 1); } else { ctx.drawImage(bmp, 0, 0, o.box[2], o.box[3]); }
            ctx.restore();
          }).catch(function () { return null; });
        }
        enter(ctx, o, k);
        if (o.type === 'path') { drawPath(ctx, o); } else { drawText(ctx, o, model); }
        ctx.restore();
        return null;
      });
    });
    return chain.then(function () { return canvas; });
  }

  return {parse: parse, renderPage: renderPage, advances: advances, textRuns: textRuns, sealPicture: sealPicture};
});
