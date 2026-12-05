(function () {
  var T = window.KagazPdfTools, R = window.KagazPdfRaster;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'kagaz-auth/vendor/pdf.worker.min.js';
  function $(id) { return document.getElementById(id); }
  var PDF = 'application/pdf';
  var SIZES = [['A4', 'A4'], ['A3', 'A3'], ['A5', 'A5'], ['Letter', 'Letter'], ['Legal', 'Legal']];
  var ANGLES = [['90', '90° clockwise'], ['180', '180°'], ['270', '90° counter-clockwise']];

  /*
   * Field: {id, label, type: file|files|text|number|select|check|color|area|image|sig, value, options, hint, accept}.
   * run(v, h) resolves to {files: [{name, bytes}], text, note}. v maps ids to values; Files stay File objects.
   */
  var TOOLS = [
    {id: 'merge', group: 'Organize', title: 'Merge PDF', fields: [{id: 'f', label: 'PDF files, in the order they should appear', type: 'files', accept: PDF}, {id: 'sort', label: 'Sort by file name', type: 'check'}],
      run: function (v, h) { var list = v.f.slice(); if (v.sort) { list.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, {numeric: true}); }); } return Promise.all(list.map(h.bytes)).then(T.merge).then(function (b) { return {files: [{name: 'merged.pdf', bytes: b}]}; }); }},
    {id: 'split', group: 'Organize', title: 'Split PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'mode', label: 'Split', type: 'select', options: [['ranges', 'At the ranges below'], ['each', 'Every page into its own file'], ['every', 'Every N pages']]}, {id: 'ranges', label: 'Ranges (one file each)', type: 'text', value: '1-3, 4-6', hint: 'Used for "At the ranges".'}, {id: 'every', label: 'N pages per file', type: 'number', value: 2}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.split(b, {mode: v.mode, ranges: v.ranges, every: v.every}, v.f.name); }).then(function (files) { return {files: files}; }); }},
    {id: 'extract', group: 'Organize', title: 'Extract PDF pages', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'pages', label: 'Pages to keep', type: 'text', value: '1-3', hint: 'For example 1-3, 5, 8- or odd / even.'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.pick(b, v.pages); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_extract.pdf', bytes: b}]}; }); }},
    {id: 'remove', group: 'Organize', title: 'Remove PDF pages', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'pages', label: 'Pages to remove', type: 'text', value: '2'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.remove(b, v.pages); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_removed.pdf', bytes: b}]}; }); }},
    {id: 'rearrange', group: 'Organize', title: 'Rearrange PDF pages', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'order', label: 'New order', type: 'text', value: '3, 1, 2', hint: 'List the pages in the order you want. A page can be repeated; pages you leave out are dropped.'}, {id: 'rev', label: 'Just reverse the whole file', type: 'check'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return v.rev ? T.reverse(b) : T.pick(b, v.order); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_rearranged.pdf', bytes: b}]}; }); }},
    {id: 'rotate', group: 'Organize', title: 'Rotate PDF pages', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'angle', label: 'Rotate', type: 'select', options: ANGLES}, {id: 'pages', label: 'Pages', type: 'text', value: 'all'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.rotate(b, {angle: v.angle, pages: v.pages}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_rotated.pdf', bytes: b}]}; }); }},
    {id: 'n-up', group: 'Organize', title: 'Pages per sheet', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'cols', label: 'Pages across', type: 'number', value: 2}, {id: 'rows', label: 'Pages down', type: 'number', value: 2}, {id: 'size', label: 'Sheet size', type: 'select', options: SIZES}, {id: 'orientation', label: 'Sheet orientation', type: 'select', options: [['auto', 'Automatic'], ['portrait', 'Portrait'], ['landscape', 'Landscape']]}, {id: 'border', label: 'Draw a thin border around each page', type: 'check'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.nUp(b, {cols: v.cols, rows: v.rows, size: v.size, orientation: v.orientation, border: v.border}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_n-up.pdf', bytes: b}]}; }); }},
    {id: 'booklet', group: 'Organize', title: 'Create booklet', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'size', label: 'Page size', type: 'select', options: [['Same', 'Same as the file']].concat(SIZES)}],
      note: 'Print double-sided (flip on the short edge), then fold the stack in half.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.booklet(b, {size: v.size}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_booklet.pdf', bytes: b}]}; }); }},
    {id: 'halve', group: 'Organize', title: 'Halve PDF pages', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'direction', label: 'Cut', type: 'select', options: [['vertical', 'Down the middle (left | right)'], ['horizontal', 'Across the middle (top / bottom)']]}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.halve(b, {direction: v.direction}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_halved.pdf', bytes: b}]}; }); }},
    {id: 'poster', group: 'Organize', title: 'Print PDF as poster', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'cols', label: 'Sheets across', type: 'number', value: 2}, {id: 'rows', label: 'Sheets down', type: 'number', value: 2}, {id: 'size', label: 'Sheet size', type: 'select', options: SIZES}, {id: 'overlap', label: 'Overlap for gluing (mm)', type: 'number', value: 5}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.poster(b, {cols: v.cols, rows: v.rows, size: v.size, overlap: v.overlap, cutMarks: true}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_poster.pdf', bytes: b}]}; }); }},
    {id: 'extract-images', group: 'Organize', title: 'Extract PDF images', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Photos (JPEG) come out unchanged; plain RGB and grey images become PNG. Other kinds are counted but not extracted: use PDF to images in Convert files for those.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.extractImages(b, v.f.name); }).then(function (r) { return {files: r.images, note: r.images.length ? (r.skipped ? r.skipped + ' other image(s) could not be extracted.' : '') : 'No extractable images were found' + (r.skipped ? ' (' + r.skipped + ' of another kind).' : '.')}; }); }},
    {id: 'bookmarks', group: 'Organize', title: 'Bookmark PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'text', label: 'Bookmarks, one per line as "Title | page"', type: 'area', value: 'Introduction | 1\n  Background | 2', hint: 'Indent a line by two spaces to nest it. Leave empty to remove all bookmarks.'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.setBookmarks(b, v.text); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_bookmarks.pdf', bytes: b}]}; }); }},

    {id: 'crop', group: 'Edit', title: 'Crop PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'top', label: 'Cut from top (mm)', type: 'number', value: 10}, {id: 'right', label: 'Cut from right (mm)', type: 'number', value: 10}, {id: 'bottom', label: 'Cut from bottom (mm)', type: 'number', value: 10}, {id: 'left', label: 'Cut from left (mm)', type: 'number', value: 10}, {id: 'pages', label: 'Pages', type: 'text', value: 'all'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.crop(b, v); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_cropped.pdf', bytes: b}]}; }); }},
    {id: 'page-size', group: 'Edit', title: 'Change PDF page size', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'size', label: 'New size', type: 'select', options: SIZES}, {id: 'orientation', label: 'Orientation', type: 'select', options: [['auto', 'Keep each page as it is'], ['portrait', 'Portrait'], ['landscape', 'Landscape']]}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.resize(b, {size: v.size, orientation: v.orientation}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_' + v.size + '.pdf', bytes: b}]}; }); }},
    {id: 'watermark', group: 'Edit', title: 'Add watermark', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'text', label: 'Text', type: 'text', value: 'CONFIDENTIAL'}, {id: 'size', label: 'Size (pt)', type: 'number', value: 60}, {id: 'opacity', label: 'Opacity (%)', type: 'number', value: 25}, {id: 'angle', label: 'Angle (degrees)', type: 'number', value: 45}, {id: 'color', label: 'Colour', type: 'color', value: '#888888'}, {id: 'layout', label: 'Layout', type: 'select', options: [['center', 'One in the centre'], ['tile', 'Repeated across the page']]}, {id: 'pages', label: 'Pages', type: 'text', value: 'all'}],
      run: function (v, h) { return Promise.all([h.bytes(v.f), h.font(v.text, true)]).then(function (r) { return T.watermark(r[0], {text: v.text, size: v.size, opacity: v.opacity / 100, angle: v.angle, color: v.color, layout: v.layout, pages: v.pages, fontBytes: r[1]}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_watermark.pdf', bytes: b}]}; }); }},
    {id: 'page-numbers', group: 'Edit', title: 'Add page numbers', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'format', label: 'Text', type: 'text', value: 'Page {n} of {total}', hint: '{n} is the page number and {total} the page count.'}, {id: 'position', label: 'Position', type: 'select', options: [['bottom-center', 'Bottom centre'], ['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-center', 'Top centre'], ['top-right', 'Top right'], ['top-left', 'Top left']]}, {id: 'start', label: 'First number', type: 'number', value: 1}, {id: 'size', label: 'Size (pt)', type: 'number', value: 11}, {id: 'skipFirst', label: 'Leave the first page without a number', type: 'check'}, {id: 'pages', label: 'Pages', type: 'text', value: 'all'}],
      run: function (v, h) { return Promise.all([h.bytes(v.f), h.font(v.format, false)]).then(function (r) { return T.pageNumbers(r[0], {format: v.format, position: v.position, start: v.start, size: v.size, skipFirst: v.skipFirst, pages: v.pages, fontBytes: r[1]}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_numbered.pdf', bytes: b}]}; }); }},
    {id: 'overlay', group: 'Edit', title: 'PDF overlay', fields: [{id: 'f', label: 'Base PDF', type: 'file', accept: PDF}, {id: 'g', label: 'PDF to lay over it (letterhead, stamp, form)', type: 'file', accept: PDF}, {id: 'mode', label: 'Place it', type: 'select', options: [['over', 'On top of the base'], ['under', 'Underneath the base']]}, {id: 'repeat', label: 'Repeat the overlay pages if the base is longer', type: 'check', value: true}],
      note: 'The result keeps the look but not links, form fields or notes of the base file.',
      run: function (v, h) { return Promise.all([h.bytes(v.f), h.bytes(v.g)]).then(function (r) { return T.overlay(r[0], r[1], {mode: v.mode, repeat: v.repeat}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_overlay.pdf', bytes: b}]}; }); }},
    {id: 'metadata', group: 'Edit', title: 'Change PDF document information', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'title', label: 'Title', type: 'text'}, {id: 'author', label: 'Author', type: 'text'}, {id: 'subject', label: 'Subject', type: 'text'}, {id: 'keywords', label: 'Keywords (comma separated)', type: 'text'}, {id: 'creator', label: 'Creator', type: 'text'}, {id: 'producer', label: 'Producer', type: 'text'}],
      onFile: function (file, h, set) { h.bytes(file).then(T.info).then(function (i) { ['title', 'author', 'subject', 'keywords', 'creator', 'producer'].forEach(function (k) { set(k, i[k]); }); }).catch(function () {}); },
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.setInfo(b, v); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_info.pdf', bytes: b}]}; }); }},
    {id: 'fill-form', group: 'Edit', title: 'Fill out PDF', fields: [{id: 'f', label: 'PDF form', type: 'file', accept: PDF}, {id: 'flat', label: 'Make the answers permanent (flatten)', type: 'check'}], dynamic: true,
      note: 'Fills the form fields the file contains. For a PDF with no fields, use Sign PDF to place text or a picture.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return T.fillForm(b, h.dynamicValues(), v.flat); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_filled.pdf', bytes: b}]}; }); }},
    {id: 'flatten', group: 'Edit', title: 'Flatten PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Turns form fields into fixed page content. Annotations such as comments are kept.',
      run: function (v, h) { return h.bytes(v.f).then(T.flatten).then(function (b) { return {files: [{name: h.stem(v.f) + '_flattened.pdf', bytes: b}]}; }); }},
    {id: 'sign', group: 'Security & privacy', title: 'Sign PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'sig', label: 'Draw your signature', type: 'sig'}, {id: 'img', label: 'or use a picture of it (PNG or JPG)', type: 'image'}, {id: 'pages', label: 'Page', type: 'text', value: '1', hint: 'Use "last" for the last page, or a list such as 1, 3.'}, {id: 'h', label: 'Horizontal position', type: 'select', options: [['0.78', 'Right'], ['0.5', 'Centre'], ['0.22', 'Left']]}, {id: 'vv', label: 'Vertical position', type: 'select', options: [['0.12', 'Bottom'], ['0.5', 'Middle'], ['0.88', 'Top']]}, {id: 'width', label: 'Width (mm)', type: 'number', value: 45}],
      note: 'This places a picture of your signature. It is not a digital certificate signature.',
      run: function (v, h) { return Promise.all([h.bytes(v.f), v.img ? h.bytes(v.img) : h.sigBytes()]).then(function (r) { if (!r[1]) { throw h.fail('Draw your signature or choose a picture first.'); } return T.stampImage(r[0], r[1], {pages: v.pages, x: +v.h, y: +v.vv, width: v.width}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_signed.pdf', bytes: b}]}; }); }},
    {id: 'strip-metadata', group: 'Security & privacy', title: 'Remove PDF metadata', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Removes author, title, dates, creator and the XMP block. Text inside the pages is not touched.',
      run: function (v, h) { return h.bytes(v.f).then(T.stripMetadata).then(function (b) { return {files: [{name: h.stem(v.f) + '_clean.pdf', bytes: b}]}; }); }},
    {id: 'redact', group: 'Security & privacy', title: 'Redact PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'terms', label: 'Words or phrases to black out, one per line', type: 'area'}, {id: 'cs', label: 'Match capitals exactly', type: 'check'}],
      note: 'Pages become pictures with the matches painted over, so the hidden text really is gone, but the rest of the text is no longer selectable. Check the result before sharing it.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return R.redact(b, v.terms.split('\n'), {caseSensitive: v.cs, progress: h.progress}); }).then(function (r) { return {files: [{name: h.stem(v.f) + '_redacted.pdf', bytes: r.bytes}], note: r.matches + ' place(s) blacked out.' + (r.matches ? '' : ' Nothing matched, so check the spelling; scanned pages have no text to find.')}; }); }},

    {id: 'compress', group: 'Optimize & repair', title: 'Compress PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'kb', label: 'Target size (KB, optional)', type: 'number', value: '', hint: 'Empty: only a lossless clean-up that keeps text selectable. With a size: pages are turned into pictures at falling quality until the file fits.'}, {id: 'pic', label: 'Always shrink the pictures (smaller, lossy)', type: 'check'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return R.compress(b, v.kb ? v.kb * 1024 : 0, {forcePictures: v.pic, progress: h.progress}).then(function (r) { return {files: [{name: h.stem(v.f) + '_compressed.pdf', bytes: r.bytes}], note: h.size(b.length) + ' → ' + h.size(r.bytes.length) + (r.mode === 'lossless' ? ' (text kept).' : r.mode === 'closest' ? ' — the closest this tool could get to the target.' : ' (pages are pictures).')}; }); }); }},
    {id: 'invert', group: 'Optimize & repair', title: 'Invert PDF colors', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Pages become pictures, so their text is no longer selectable.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return R.rasterize(b, {scale: 2, quality: 0.88, filter: 'invert', progress: h.progress}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_inverted.pdf', bytes: b}]}; }); }},
    {id: 'greyscale', group: 'Optimize & repair', title: 'PDF to greyscale', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Pages become pictures, so their text is no longer selectable.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return R.rasterize(b, {scale: 2, quality: 0.85, filter: 'grey', progress: h.progress}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_grey.pdf', bytes: b}]}; }); }},

    {id: 'info', group: 'View & check', title: 'PDF info', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      run: function (v, h) { return h.bytes(v.f).then(T.info).then(function (i) { return {text: ['File size: ' + h.size(i.bytes), 'PDF version: ' + i.version, 'Pages: ' + i.pages, 'Form fields: ' + i.formFields, 'Page sizes (mm): ' + i.sizes.slice(0, 20).map(function (s) { return s[0] + ' × ' + s[1]; }).join(', ') + (i.sizes.length > 20 ? ' …' : ''), 'Title: ' + i.title, 'Author: ' + i.author, 'Subject: ' + i.subject, 'Keywords: ' + i.keywords, 'Creator: ' + i.creator, 'Producer: ' + i.producer, 'Created: ' + i.created, 'Modified: ' + i.modified].join('\n')}; }); }},
    {id: 'view', group: 'View & check', title: 'View and print PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return h.view(b); }); }},
    {id: 'search', group: 'View & check', title: 'Search in PDFs', fields: [{id: 'f', label: 'PDF files', type: 'files', accept: PDF}, {id: 'term', label: 'Search for', type: 'text'}, {id: 'cs', label: 'Match capitals exactly', type: 'check'}],
      run: function (v, h) { return Promise.all(v.f.map(function (f) { return h.bytes(f).then(function (b) { return {name: f.name, bytes: b}; }); })).then(function (files) { return R.search(files, v.term, {caseSensitive: v.cs}); }).then(function (hits) { return {text: hits.length ? hits.length + ' match(es)\n\n' + hits.slice(0, 500).map(function (x) { return x.file + ', page ' + x.page + ': ' + x.line; }).join('\n') : 'No matches. Scanned pages have no text to search; run OCR first.'}; }); }},
    {id: 'compare', group: 'View & check', title: 'Compare PDFs', fields: [{id: 'f', label: 'First PDF (original)', type: 'file', accept: PDF}, {id: 'g', label: 'Second PDF (changed)', type: 'file', accept: PDF}],
      note: 'The result PDF shows the changed pages: red is only in the first file, green only in the second.',
      run: function (v, h) { return Promise.all([h.bytes(v.f), h.bytes(v.g)]).then(function (r) { return R.compare(r[0], r[1]); }).then(function (r) { var changed = r.pages.filter(function (p) { return p.state !== 'same'; }); var lines = changed.map(function (p) { return 'Page ' + p.page + ': ' + p.state.replace(/-/g, ' ') + (p.removed.length ? '\n  only in the first: ' + p.removed.slice(0, 8).join(' | ') : '') + (p.added.length ? '\n  only in the second: ' + p.added.slice(0, 8).join(' | ') : ''); }); return {files: r.bytes ? [{name: 'comparison.pdf', bytes: r.bytes}] : [], text: changed.length ? changed.length + ' of ' + r.pages.length + ' page(s) differ.\n\n' + lines.join('\n') : 'The two files look the same on all ' + r.pages.length + ' page(s).'}; }); }},
    {id: 'to-images', group: 'View & check', title: 'PDF to images', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'fmt', label: 'Format', type: 'select', options: [['png', 'PNG'], ['jpeg', 'JPG']]}, {id: 'dpi', label: 'Resolution (dpi)', type: 'number', value: 150}, {id: 'pages', label: 'Pages', type: 'text', value: 'all'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return R.open(b).then(function (doc) { var pick = T.parseRanges(v.pages, doc.numPages), files = [], ext = v.fmt === 'jpeg' ? 'jpg' : 'png'; return pick.reduce(function (chain, i) { return chain.then(function () { h.progress(files.length + 1, pick.length); return doc.getPage(i + 1).then(function (page) { var vp = page.getViewport({scale: Math.min(6, Math.max(0.3, v.dpi / 72))}), c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); return page.render({canvasContext: ctx, viewport: vp}).promise.then(function () { return new Promise(function (res) { c.toBlob(res, 'image/' + v.fmt, 0.92); }); }).then(function (blob) { return blob.arrayBuffer(); }).then(function (ab) { files.push({name: h.stem(v.f) + '_' + String(i + 1).padStart(3, '0') + '.' + ext, bytes: new Uint8Array(ab)}); }); }); }); }, Promise.resolve()).then(function () { doc.destroy(); return {files: files}; }); }); }); }},
    {id: 'ocr', group: 'View & check', title: 'OCR: make a scan searchable', fields: [{id: 'f', label: 'Scanned PDF', type: 'file', accept: PDF}, {id: 'lang', label: 'Language of the text', type: 'select', options: [['eng', 'English'], ['hin', 'Hindi'], ['eng+hin', 'English and Hindi']]}, {id: 'pages', label: 'Pages', type: 'text', value: 'all'}, {id: 'dpi', label: 'Scan quality (dpi)', type: 'number', value: 200}, {id: 'mode', label: 'Result', type: 'select', options: [['both', 'Searchable PDF and text file'], ['pdf', 'Searchable PDF'], ['text', 'Text file only']]}],
      note: 'Runs on this device and can take a few seconds per page. The searchable PDF is rebuilt from page pictures, so it can be larger than the original.',
      run: function (v, h) { var E = window.KAGAZ_EXTRAS; return h.bytes(v.f).then(function (b) { return R.open(b).then(function (doc) { var pick = T.parseRanges(v.pages, doc.numPages); return E.ocr(b, {lang: v.lang, dpi: v.dpi, pages: pick, searchable: v.mode !== 'text', progress: h.progress}); }); }).then(function (r) { var files = [], stem = h.stem(v.f); if (r.bytes) { files.push({name: stem + '_ocr.pdf', bytes: r.bytes}); } if (v.mode !== 'pdf') { files.push({name: stem + '_ocr.txt', bytes: new TextEncoder().encode(r.text)}); } return {files: files, note: r.text.trim() ? '' : 'No text was recognised. Try a higher scan quality or another language.'}; }); }},
    {id: 'protect', group: 'Security & privacy', title: 'Protect PDF with a password', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'pw', label: 'Password to open the file', type: 'password'}, {id: 'owner', label: 'Owner password (optional, needed to change the limits below)', type: 'password'}, {id: 'print', label: 'Allow printing', type: 'check', value: true}, {id: 'copy', label: 'Allow copying text', type: 'check', value: true}, {id: 'edit', label: 'Allow editing', type: 'check', value: false}],
      note: 'Uses 256-bit AES. Keep the password safe: it cannot be recovered.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.protect(b, v.pw, v.owner, {print: v.print, copy: v.copy, edit: v.edit}); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_protected.pdf', bytes: b}]}; }); }},
    {id: 'unlock', group: 'Security & privacy', title: 'Unlock PDF', fields: [{id: 'f', label: 'Protected PDF', type: 'file', accept: PDF}, {id: 'pw', label: 'Password (leave empty if it only has editing limits)', type: 'password'}],
      note: 'Removes the password and the limits. Use it only on files you are allowed to open.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.unlock(b, v.pw); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_unlocked.pdf', bytes: b}]}; }); }},
    {id: 'to-word', group: 'View & check', title: 'PDF to Word (text)', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Keeps the text, one paragraph per line, and starts a new page where the PDF does. Pictures, fonts and layout are not kept. A scan has no text: run OCR first.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.toWord(b); }).then(function (b) { return {files: [{name: h.stem(v.f) + '.docx', bytes: b}]}; }); }},
    {id: 'to-excel', group: 'View & check', title: 'PDF to Excel (tables)', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Makes one sheet per page. Each line becomes a row and wide gaps start a new column, so tables come out as cells. Check the result.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.toExcel(b); }).then(function (b) { return {files: [{name: h.stem(v.f) + '.xlsx', bytes: b}]}; }); }},
    {id: 'to-html', group: 'View & check', title: 'PDF to HTML (text)', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Keeps the text, one paragraph per line, with a heading for each page. Pictures and layout are not kept.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.toHtml(b, h.stem(v.f)); }).then(function (b) { return {files: [{name: h.stem(v.f) + '.html', bytes: b}]}; }); }},
    {id: 'to-markdown', group: 'View & check', title: 'PDF to Markdown (text)', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Keeps the text with a blank line between lines and a rule between pages. Headings and tables are not detected.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.toMarkdown(b); }).then(function (b) { return {files: [{name: h.stem(v.f) + '.md', bytes: b}]}; }); }},
    {id: 'to-rtf', group: 'View & check', title: 'PDF to RTF (text)', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      note: 'Keeps the text and the page breaks. Opens in Word, WordPad and LibreOffice.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.toRtf(b); }).then(function (b) { return {files: [{name: h.stem(v.f) + '.rtf', bytes: b}]}; }); }},
    {id: 'check-pdfa', group: 'View & check', title: 'Check PDF/A', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.checkPdfA(b); }).then(function (t) { return {text: t}; }); }},
    {id: 'check-access', group: 'View & check', title: 'Check PDF accessibility', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.checkAccessibility(b); }).then(function (t) { return {text: t}; }); }},
    {id: 'verify-sign', group: 'View & check', title: 'Verify PDF signatures', fields: [{id: 'f', label: 'Signed PDF file', type: 'file', accept: PDF}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.verifySignatures(b); }).then(function (t) { return {text: t}; }); }},
    {id: 'repair', group: 'Optimize & repair', title: 'Repair PDF', fields: [{id: 'f', label: 'Damaged PDF file', type: 'file', accept: PDF}],
      note: 'Rebuilds the file structure, which fixes many files that will not open. A file with missing data cannot be recovered.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.repair(b); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_repaired.pdf', bytes: b}]}; }); }},
    {id: 'rasterize', group: 'Optimize & repair', title: 'Rasterize PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'dpi', label: 'Quality (pixels per inch)', type: 'number', value: 150}],
      note: 'Turns every page into a picture. Hidden text, layers and form fields are gone and the text can no longer be selected.',
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.rasterize(b, v.dpi); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_rasterized.pdf', bytes: b}]}; }); }},
    {id: 'viewer-prefs', group: 'Edit', title: 'Set PDF viewer preferences', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'layout', label: 'Page layout', type: 'select', options: [['SinglePage', 'One page at a time'], ['OneColumn', 'One long column'], ['TwoColumnLeft', 'Two columns'], ['TwoPageLeft', 'Two pages, like a book']]}, {id: 'mode', label: 'Side panel', type: 'select', options: [['UseNone', 'Closed'], ['UseOutlines', 'Bookmarks'], ['UseThumbs', 'Page thumbnails']]}, {id: 'hideToolbar', label: 'Hide the toolbar', type: 'check'}, {id: 'hideMenubar', label: 'Hide the menu bar', type: 'check'}, {id: 'fitWindow', label: 'Fit the window to the first page', type: 'check'}, {id: 'centerWindow', label: 'Centre the window on screen', type: 'check'}, {id: 'displayTitle', label: 'Show the title, not the file name, in the window bar', type: 'check', value: true}, {id: 'title', label: 'Title', type: 'text'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return window.KAGAZ_EXTRAS.viewerPreferences(b, v); }).then(function (b) { return {files: [{name: h.stem(v.f) + '_view.pdf', bytes: b}]}; }); }},
    {id: 'svg-to-pdf', group: 'Organize', title: 'SVG to PDF', fields: [{id: 'f', label: 'SVG files, one page each', type: 'files', accept: '.svg,image/svg+xml'}],
      note: 'Each drawing becomes a page the size of the drawing. It is placed as a sharp picture, not as vectors.',
      run: function (v, h) { return window.KAGAZ_EXTRAS.svgToPdf(v.f).then(function (b) { return {files: [{name: 'drawings.pdf', bytes: b}]}; }); }},
    {id: 'copy-text', group: 'View & check', title: 'Copy text from PDF', fields: [{id: 'f', label: 'PDF file', type: 'file', accept: PDF}, {id: 'pages', label: 'Pages', type: 'text', value: 'all'}],
      run: function (v, h) { return h.bytes(v.f).then(function (b) { return R.textOf(b).then(function (pages) { var pick = T.parseRanges(v.pages, pages.length); var text = pick.map(function (i) { return pages[i].join('\n'); }).join('\n\n'); return {text: text || 'No text found. Scanned pages have no text; run OCR first.', files: text ? [{name: h.stem(v.f) + '.txt', bytes: new TextEncoder().encode(text)}] : []}; }); }); }}
  ];

  var current = null, sigCanvas = null, sigInk = false, dynamic = {}, lastUrls = [];
  var panel = $('panel'), out = $('out'), list = $('list');

  function fail(m) { var e = new Error(m); e.userMessage = true; return e; }
  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function stem(f) { return f.name.replace(/\.pdf$/i, ''); }
  function bytes(f) { return f.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function progress(i, n) { out.textContent = 'Working… page ' + i + ' of ' + n; }

  var fontCache = {};
  function font(text, bold) {
    if (!T.needsUnicode(text)) { return Promise.resolve(null); }
    var path = 'kagaz-auth/vendor/DejaVuSans' + (bold ? '-Bold' : '') + '.ttf';
    if (!fontCache[path]) { fontCache[path] = fetch(path).then(function (r) { if (!r.ok) { throw fail('The Unicode font could not be loaded.'); } return r.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); }); }
    return fontCache[path];
  }

  function sigBytes() {
    if (!sigCanvas || !sigCanvas.dataset.drawn) { return Promise.resolve(null); }
    return new Promise(function (resolve) { sigCanvas.toBlob(function (b) { b.arrayBuffer().then(function (ab) { resolve(new Uint8Array(ab)); }); }, 'image/png'); });
  }

  function dynamicValues() { return dynamic; }

  function view(b) {
    var box = document.createElement('div');
    out.textContent = '';
    var bar = document.createElement('p'), print = document.createElement('button');
    print.type = 'button'; print.textContent = 'Print'; print.className = 'noprint'; print.addEventListener('click', function () { window.print(); });
    bar.appendChild(print); out.appendChild(bar); out.appendChild(box);
    return R.view(box, b, {scale: 1.4}).then(function (n) { return {note: n + ' page(s).', keep: true}; });
  }

  var helpers = {bytes: bytes, stem: stem, font: font, fail: fail, size: size, progress: progress, sigBytes: sigBytes, dynamicValues: dynamicValues, view: view};

  function download(name, data, type) {
    var url = URL.createObjectURL(new Blob([data], {type: type || 'application/octet-stream'}));
    lastUrls.push(url);
    return url;
  }

  function mimeOf(name) { return /\.pdf$/i.test(name) ? PDF : /\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.txt$/i.test(name) ? 'text/plain' : /\.zip$/i.test(name) ? 'application/zip' : 'application/octet-stream'; }

  function link(name, data) {
    var a = document.createElement('a'); a.href = download(name, data, mimeOf(name)); a.download = name; a.textContent = 'Download ' + name + ' (' + size(data.length) + ')'; return a;
  }

  function show(result, tool) {
    lastUrls.splice(0).forEach(function (u) { URL.revokeObjectURL(u); });
    if (result && result.keep) { var p = document.createElement('p'); p.textContent = result.note || ''; out.appendChild(p); return; }
    out.textContent = '';
    if (result.note) { var n = document.createElement('p'); n.textContent = result.note; out.appendChild(n); }
    if (result.text) { var pre = document.createElement('pre'); pre.textContent = result.text; out.appendChild(pre); }
    var files = result.files || [];
    if (!files.length) { return; }
    var p2 = document.createElement('p'); out.appendChild(p2);
    if (files.length > 1) {
      var z = link((tool.id + '.zip'), T.zip(files)); z.textContent = 'Download all as a zip (' + files.length + ' files)'; p2.appendChild(z);
      var ul = document.createElement('ul'); files.forEach(function (f) { var li = document.createElement('li'); li.appendChild(link(f.name, f.bytes)); ul.appendChild(li); }); out.appendChild(ul);
      z.click();
    } else { var a = link(files[0].name, files[0].bytes); p2.appendChild(a); a.click(); }
  }

  function values(tool, form) {
    var v = {};
    tool.fields.forEach(function (f) {
      var el = form.elements[f.id];
      if (f.type === 'file') { v[f.id] = el.files[0] || null; if (!v[f.id]) { throw fail('Choose the file first: ' + f.label + '.'); } }
      else if (f.type === 'files') { v[f.id] = Array.prototype.slice.call(el.files); if (!v[f.id].length) { throw fail('Choose at least one file.'); } }
      else if (f.type === 'image') { v[f.id] = el && el.files[0] || null; }
      else if (f.type === 'check') { v[f.id] = el.checked; }
      else if (f.type === 'number') { v[f.id] = el.value === '' ? '' : +el.value; }
      else if (f.type === 'sig') { v[f.id] = null; }
      else { v[f.id] = el.value; }
    });
    return v;
  }

  function field(tool, f, form) {
    var wrap = document.createElement('div'), label = document.createElement('label'), el;
    label.textContent = f.label; label.htmlFor = 'f_' + f.id;
    if (f.type === 'select') { el = document.createElement('select'); f.options.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; el.appendChild(op); }); }
    else if (f.type === 'area') { el = document.createElement('textarea'); el.rows = 5; el.value = f.value || ''; }
    else if (f.type === 'sig') { return signaturePad(label); }
    else {
      el = document.createElement('input');
      el.type = f.type === 'files' || f.type === 'image' ? 'file' : f.type === 'file' ? 'file' : f.type === 'check' ? 'checkbox' : f.type === 'number' ? 'number' : f.type === 'color' ? 'color' : f.type === 'password' ? 'password' : 'text';
      if (f.type === 'files') { el.multiple = true; }
      if (f.type === 'image') { el.accept = 'image/png,image/jpeg'; } else if (f.accept) { el.accept = f.accept; }
      if (f.type === 'check') { el.checked = !!f.value; } else if (f.type !== 'file' && f.type !== 'files' && f.type !== 'image' && f.value != null) { el.value = f.value; }
      if (f.type === 'number') { el.step = 'any'; }
    }
    el.id = 'f_' + f.id; el.name = f.id;
    if (f.type === 'check') { label.insertBefore(el, label.firstChild); wrap.appendChild(label); } else { wrap.appendChild(label); wrap.appendChild(el); }
    if (f.hint) { var hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = f.hint; wrap.appendChild(hint); }
    if (f.type === 'file' && tool.onFile) { el.addEventListener('change', function () { if (el.files[0]) { tool.onFile(el.files[0], helpers, function (k, val) { if (form.elements[k]) { form.elements[k].value = val; } }); } }); }
    if (f.type === 'file' && tool.dynamic) { el.addEventListener('change', function () { buildDynamic(el.files[0], wrap); }); }
    return wrap;
  }

  function buildDynamic(file, after) {
    var old = document.getElementById('dyn'); if (old) { old.remove(); }
    dynamic = {};
    if (!file) { return; }
    var box = document.createElement('div'); box.id = 'dyn'; after.after(box);
    bytes(file).then(T.formFields).then(function (fields) {
      if (!fields.length) { box.textContent = 'This PDF has no form fields.'; return; }
      fields.forEach(function (fl) {
        var row = document.createElement('div'), lab = document.createElement('label'), inp;
        lab.textContent = fl.name;
        if (fl.type === 'CheckBox') { inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!fl.value; dynamic[fl.name] = !!fl.value; inp.addEventListener('change', function () { dynamic[fl.name] = inp.checked; }); lab.insertBefore(inp, lab.firstChild); row.appendChild(lab); }
        else if (fl.options.length) { inp = document.createElement('select'); var blank = document.createElement('option'); blank.value = ''; blank.textContent = '—'; inp.appendChild(blank); fl.options.forEach(function (o) { var op = document.createElement('option'); op.value = o; op.textContent = o; inp.appendChild(op); }); inp.value = fl.value || ''; inp.addEventListener('change', function () { dynamic[fl.name] = inp.value; }); row.appendChild(lab); row.appendChild(inp); }
        else if (fl.type === 'TextField') { inp = document.createElement('input'); inp.type = 'text'; inp.value = fl.value || ''; dynamic[fl.name] = inp.value; inp.addEventListener('input', function () { dynamic[fl.name] = inp.value; }); row.appendChild(lab); row.appendChild(inp); }
        else { return; }
        box.appendChild(row);
      });
    }).catch(function (e) { box.textContent = e.userMessage ? e.message : 'The form could not be read.'; });
  }

  function signaturePad(label) {
    var wrap = document.createElement('div'), c = document.createElement('canvas'), clear = document.createElement('button');
    c.width = 480; c.height = 160; c.className = 'sig'; c.setAttribute('aria-label', 'Signature drawing area'); sigCanvas = c; delete c.dataset.drawn;
    var ctx = c.getContext('2d'); ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#111';
    function at(e) { var r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; }
    c.addEventListener('pointerdown', function (e) { sigInk = true; c.setPointerCapture(e.pointerId); var p = at(e); ctx.beginPath(); ctx.moveTo(p[0], p[1]); c.dataset.drawn = '1'; });
    c.addEventListener('pointermove', function (e) { if (!sigInk) { return; } var p = at(e); ctx.lineTo(p[0], p[1]); ctx.stroke(); });
    ['pointerup', 'pointercancel'].forEach(function (n) { c.addEventListener(n, function () { sigInk = false; }); });
    clear.type = 'button'; clear.textContent = 'Clear'; clear.addEventListener('click', function () { ctx.clearRect(0, 0, c.width, c.height); delete c.dataset.drawn; });
    wrap.appendChild(label); wrap.appendChild(c); wrap.appendChild(clear); return wrap;
  }

  function open(id) {
    var tool = TOOLS.filter(function (t) { return t.id === id; })[0] || TOOLS[0];
    current = tool; dynamic = {}; sigCanvas = null; out.textContent = '';
    Array.prototype.forEach.call(list.querySelectorAll('a'), function (a) { a.classList.toggle('on', a.getAttribute('data-id') === tool.id); });
    panel.textContent = '';
    var h = document.createElement('h2'), form = document.createElement('form');
    h.textContent = tool.title; panel.appendChild(h);
    if (tool.note) { var n = document.createElement('p'); n.className = 'hint'; n.textContent = tool.note; panel.appendChild(n); }
    tool.fields.forEach(function (f) { form.appendChild(field(tool, f, form)); });
    var go = document.createElement('button'); go.type = 'submit'; go.textContent = tool.id === 'view' ? 'Open' : 'Run'; form.appendChild(go);
    var err = document.createElement('div'); err.className = 'err'; err.setAttribute('role', 'alert'); form.appendChild(err);
    form.addEventListener('submit', function (e) {
      e.preventDefault(); err.textContent = ''; out.textContent = ''; go.disabled = true;
      var v; try { v = values(tool, form); } catch (x) { err.textContent = x.message; go.disabled = false; return; }
      out.textContent = 'Working…';
      Promise.resolve().then(function () { return tool.run(v, helpers); }).then(function (r) { show(r || {}, tool); }).catch(function (x) { out.textContent = ''; err.textContent = x && x.userMessage ? x.message : 'This did not work: ' + (x && x.message ? x.message : 'unknown error') + '.'; }).then(function () { go.disabled = false; });
    });
    panel.appendChild(form);
  }

  var groups = [];
  TOOLS.forEach(function (t) { if (groups.indexOf(t.group) === -1) { groups.push(t.group); } });
  groups.forEach(function (g) {
    var h = document.createElement('h3'); h.textContent = g; list.appendChild(h);
    TOOLS.filter(function (t) { return t.group === g; }).forEach(function (t) {
      var a = document.createElement('a'); a.href = '#' + t.id; a.textContent = t.title; a.setAttribute('data-id', t.id); list.appendChild(a);
    });
  });
  function fromHash() { open((location.hash || '').replace('#', '') || TOOLS[0].id); }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
