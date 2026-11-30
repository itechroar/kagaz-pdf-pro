/**
 * Basic OFD (GB/T 33190, the Chinese open fixed-layout format) reader that draws pages to canvases
 * for PDF export. Handles page size, text with per-glyph spacing, simple paths (lines, curves,
 * fills, strokes) and embedded images. Not handled: annotations and stamps, templates, clipping,
 * transforms, gradients, and embedded fonts, so text uses whichever system font matches by name.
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

  function parseObjects(layer) {
    var objs = [];
    layer.children.forEach(function (n) {
      var b = box(n.attrs.Boundary);
      if (n.name === 'TextObject' && b) {
        objs.push({type: 'text', box: b, font: n.attrs.Font, size: Number(n.attrs.Size) || 3.5, weight: Number(n.attrs.Weight) || 400, italic: n.attrs.Italic === 'true',
          fill: colour(n, 'FillColor', 'rgb(0,0,0)'),
          codes: Xml.all(n, 'TextCode').map(function (t) { return {x: Number(t.attrs.X) || 0, y: Number(t.attrs.Y) || 0, deltaX: t.attrs.DeltaX, text: t.text}; })});
      } else if (n.name === 'PathObject' && b) {
        objs.push({type: 'path', box: b, lineWidth: Number(n.attrs.LineWidth) || 0.353, stroke: n.attrs.Stroke !== 'false', fillIt: n.attrs.Fill === 'true',
          strokeColor: colour(n, 'StrokeColor', 'rgb(0,0,0)'), fillColor: colour(n, 'FillColor', 'rgb(0,0,0)'), data: Xml.text(n, 'AbbreviatedData')});
      } else if (n.name === 'ImageObject' && b) {
        objs.push({type: 'image', box: b, resource: n.attrs.ResourceID});
      } else if (n.name === 'Layer' || n.name === 'CompositeObject') {
        objs = objs.concat(parseObjects(n));
      }
    });
    return objs;
  }

  /** Reads an OFD package. Returns {pages: [{width, height, objects}], images: {id: Uint8Array}, fonts: {id: name}} in millimetres. */
  function parse(bytes) {
    var files;
    try { files = fflate.unzipSync(bytes); } catch (e) { throw new Error('This is not an OFD file (it is not a zip archive).'); }
    function text(p) { var f = files[p]; if (!f) { throw new Error('OFD package is missing ' + p + '.'); } return new TextDecoder('utf-8').decode(f); }
    if (!files['OFD.xml']) { throw new Error('This is not an OFD file: OFD.xml is missing.'); }
    var docRoot = Xml.text(Xml.parse(text('OFD.xml')), 'DocBody/DocRoot');
    if (!docRoot) { throw new Error('OFD.xml does not name a document.'); }
    var docDir = dirOf(docRoot), doc = Xml.parse(text(docRoot)), common = Xml.find(doc, 'CommonData');
    var defaultBox = box(Xml.text(common, 'PageArea/PhysicalBox')) || [0, 0, 210, 297];
    var fonts = {}, images = {};
    function readRes(relPath) {
      if (!relPath) { return; }
      var path = join(docDir, relPath), res;
      if (!files[path]) { return; }
      res = Xml.parse(text(path));
      var base = join(dirOf(path), res.attrs.BaseLoc || '');
      Xml.all(Xml.find(res, 'Fonts'), 'Font').forEach(function (f) { fonts[f.attrs.ID] = f.attrs.FamilyName || f.attrs.FontName || ''; });
      Xml.all(Xml.find(res, 'MultiMedias'), 'MultiMedia').forEach(function (m) {
        var file = Xml.text(m, 'MediaFile'), full = file ? join(base, file) : '';
        if (m.attrs.Type === 'Image' && files[full]) { images[m.attrs.ID] = files[full]; }
      });
    }
    Xml.all(common, 'PublicRes').forEach(function (r) { readRes(r.text.trim()); });
    Xml.all(common, 'DocumentRes').forEach(function (r) { readRes(r.text.trim()); });
    var pages = Xml.all(Xml.find(doc, 'Pages'), 'Page').map(function (p) {
      var loc = join(docDir, p.attrs.BaseLoc || ''), page = Xml.parse(text(loc)), b = box(Xml.text(page, 'Area/PhysicalBox')) || defaultBox;
      var objects = [];
      Xml.all(Xml.find(page, 'Content'), 'Layer').forEach(function (layer) { objects = objects.concat(parseObjects(layer)); });
      return {width: b[2], height: b[3], objects: objects};
    });
    if (!pages.length) { throw new Error('This OFD file has no pages.'); }
    return {pages: pages, images: images, fonts: fonts};
  }

  function drawPath(ctx, o, k) {
    var t = String(o.data).trim().split(/\s+/), i = 0, bx = o.box[0], by = o.box[1];
    function pt(a, b) { return [(bx + Number(a)) * k, (by + Number(b)) * k]; }
    ctx.beginPath();
    while (i < t.length) {
      var c = t[i++], a;
      if (c === 'M' || c === 'S') { a = pt(t[i], t[i + 1]); ctx.moveTo(a[0], a[1]); i += 2; }
      else if (c === 'L') { a = pt(t[i], t[i + 1]); ctx.lineTo(a[0], a[1]); i += 2; }
      else if (c === 'B') { var p1 = pt(t[i], t[i + 1]), p2 = pt(t[i + 2], t[i + 3]), p3 = pt(t[i + 4], t[i + 5]); ctx.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]); i += 6; }
      else if (c === 'Q') { var q1 = pt(t[i], t[i + 1]), q2 = pt(t[i + 2], t[i + 3]); ctx.quadraticCurveTo(q1[0], q1[1], q2[0], q2[1]); i += 4; }
      else if (c === 'A') { i += 7; }
      else if (c === 'C') { ctx.closePath(); }
    }
    if (o.fillIt) { ctx.fillStyle = o.fillColor; ctx.fill(); }
    if (o.stroke) { ctx.strokeStyle = o.strokeColor; ctx.lineWidth = Math.max(o.lineWidth * k, 0.5); ctx.stroke(); }
  }

  /** Draws one parsed page to a new canvas at the given dpi. Resolves to the canvas. */
  function renderPage(model, page, dpi) {
    var k = (dpi || 150) / 25.4, canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(page.width * k)); canvas.height = Math.max(1, Math.round(page.height * k));
    var ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    var chain = Promise.resolve();
    page.objects.forEach(function (o) {
      chain = chain.then(function () {
        if (o.type === 'path') { drawPath(ctx, o, k); return null; }
        if (o.type === 'text') {
          var family = model.fonts[o.font] ? "'" + model.fonts[o.font].replace(/'/g, '') + "'," + FONT_FALLBACK : FONT_FALLBACK;
          ctx.font = (o.italic ? 'italic ' : '') + (o.weight >= 600 ? 'bold ' : '') + (o.size * k) + 'px ' + family; ctx.fillStyle = o.fill; ctx.textBaseline = 'alphabetic';
          o.codes.forEach(function (c) {
            var chars = Array.from(c.text), adv = advances(c.deltaX, chars.length), x = o.box[0] + c.x, y = o.box[1] + c.y;
            if (!adv) { ctx.fillText(c.text, x * k, y * k); return; }
            chars.forEach(function (ch, i) { ctx.fillText(ch, x * k, y * k); x += i < adv.length ? adv[i] : 0; });
          });
          return null;
        }
        var data = model.images[o.resource];
        if (!data) { return null; }
        return createImageBitmap(new Blob([data])).then(function (bmp) { ctx.drawImage(bmp, o.box[0] * k, o.box[1] * k, o.box[2] * k, o.box[3] * k); }).catch(function () { return null; });
      });
    });
    return chain.then(function () { return canvas; });
  }

  return {parse: parse, renderPage: renderPage, advances: advances};
});
