/*
 * The Browser workspace's own tool list: one entry per tool, grouped by what the person wants to do.
 * Every entry runs with no server. `page` is relative to the site root; `hash` selects a tool on
 * pdf-tools.html, `card` (1-based) selects one card on a multi-card page. Ids are persisted in the
 * workspace's hidden-tools setting, so never rename one.
 */
window.KAGAZ_WS = (function () {
  var P = 'pdf-tools.html';
  function pdf(id, name, desc) { return {id: id, name: name, desc: desc, page: P, hash: id}; }
  function card(id, name, desc, page, n) { return {id: id, name: name, desc: desc, page: page, card: n}; }
  var GROUPS = [
    ['Organize pages', 'Combine, split and reorder', [
      pdf('merge', 'Merge PDF', 'Join several PDFs into one file.'),
      pdf('split', 'Split PDF', 'Cut one PDF into several by page ranges or size.'),
      pdf('extract', 'Extract pages', 'Keep only the pages you choose.'),
      pdf('remove', 'Remove pages', 'Delete pages you do not want.'),
      pdf('rearrange', 'Rearrange pages', 'Change the page order or reverse it.'),
      pdf('rotate', 'Rotate pages', 'Turn all or some pages by 90, 180 or 270 degrees.'),
      pdf('n-up', 'Pages per sheet', 'Print several pages on one sheet.'),
      pdf('booklet', 'Create booklet', 'Reorder pages so a double-sided print folds into a booklet.'),
      pdf('halve', 'Halve pages', 'Cut each page in two, for scanned spreads.'),
      pdf('poster', 'Print as poster', 'Tile a page across several sheets with cut marks.')
    ]],
    ['Edit a PDF', 'Change how a file looks', [
      {id: 'edit', name: 'Edit PDF', desc: 'Add text, highlights, boxes, drawings and pictures.', page: 'edit-pdf.html'},
      pdf('watermark', 'Add watermark', 'Stamp text across every page.'),
      pdf('page-numbers', 'Add page numbers', 'Number the pages in a corner or the footer.'),
      pdf('crop', 'Crop pages', 'Trim margins by millimetres.'),
      pdf('page-size', 'Change page size', 'Fit pages to A4, Letter and other sizes.'),
      pdf('overlay', 'Overlay letterhead', 'Lay one PDF over another.'),
      pdf('bookmarks', 'Add bookmarks', 'Add a clickable outline.'),
      pdf('metadata', 'Edit document info', 'Set title, author and keywords.'),
      pdf('fill-form', 'Fill a form', 'Fill the fields in a PDF form.'),
      pdf('flatten', 'Flatten form fields', 'Make filled-in answers permanent.'),
      pdf('viewer-prefs', 'Viewer preferences', 'Choose how the file opens: layout, panels, title.')
    ]],
    ['Sign and protect', 'Sign, hide and clean', [
      pdf('sign', 'Sign PDF', 'Draw or type a signature, or place a picture.'),
      pdf('redact', 'Redact', 'Black out text for good.'),
      pdf('protect', 'Protect with password', 'Lock a PDF with a password and limits.'),
      pdf('unlock', 'Unlock PDF', 'Remove a password you know.'),
      pdf('strip-metadata', 'Remove hidden info', 'Clear author, dates and other metadata.')
    ]],
    ['Smaller and cleaner', 'Shrink, recolour', [
      pdf('compress', 'Compress PDF', 'Make the file smaller, or aim for a size in KB or MB.'),
      pdf('repair', 'Repair PDF', 'Rebuild a file that will not open.'),
      pdf('rasterize', 'Rasterize PDF', 'Turn pages into pictures to flatten everything.'),
      pdf('greyscale', 'Convert to greyscale', 'Turn colour pages grey to save ink.'),
      pdf('invert', 'Invert colours', 'Swap light and dark for night reading.')
    ]],
    ['Read and compare', 'Look inside a file', [
      pdf('view', 'View and print', 'Open a PDF and print it.'),
      pdf('search', 'Search in PDFs', 'Find words across one or more files.'),
      pdf('compare', 'Compare two PDFs', 'See which pages differ.'),
      pdf('info', 'PDF info', 'Pages, size, version and properties.'),
      pdf('copy-text', 'Copy text', 'Pull the text out of a PDF.'),
      pdf('check-pdfa', 'Check PDF/A', 'See whether a file declares itself an archive PDF.'),
      pdf('check-access', 'Check accessibility', 'Tags, language, title and text on every page.'),
      pdf('verify-sign', 'Verify signatures', 'See whether a signed file was changed afterwards.')
    ]],
    ['Convert', 'Move between formats', [
      pdf('ocr', 'OCR scanned PDF', 'Read text from scans and make the PDF searchable. English and Hindi.'),
      pdf('to-word', 'PDF to Word', 'Save the text of a PDF as a Word file.'),
      pdf('to-excel', 'PDF to Excel', 'Turn tables in a PDF into Excel sheets.'),
      pdf('to-html', 'PDF to HTML', 'Save the text of a PDF as a web page.'),
      pdf('to-markdown', 'PDF to Markdown', 'Save the text of a PDF as Markdown.'),
      pdf('to-rtf', 'PDF to RTF', 'Save the text of a PDF as a rich text file.'),
      pdf('svg-to-pdf', 'SVG to PDF', 'Put SVG drawings on PDF pages.'),
      pdf('to-images', 'PDF to images', 'Save each page as a JPG or PNG.'),
      pdf('extract-images', 'Extract embedded images', 'Save the pictures inside a PDF.'),
      card('photos-to-pdf', 'Photos to PDF', 'Turn photos, or a camera scan, into one PDF.', 'images.html', 2),
      card('image-convert', 'Compress or convert images', 'Resize, shrink and switch image formats.', 'images.html', 1),
      card('heic', 'HEIC to JPG, PNG or PDF', 'Open iPhone photos anywhere.', 'converters.html', 1),
      card('pdf-svg', 'PDF to SVG', 'Turn a page into a vector drawing.', 'converters.html', 2),
      card('pdf-ods', 'PDF to spreadsheet', 'Pull tables into an ODS sheet.', 'converters.html', 3),
      card('udf', 'UDF to PDF', 'Open Turkish UYAP documents.', 'converters.html', 4),
      card('ofd', 'OFD to PDF', 'Open Chinese OFD documents.', 'converters.html', 5)
    ]],
    ['Create', 'Make something new', [
      card('write', 'Write a PDF', 'Type text and save it as a PDF.', 'documents.html', 1),
      card('invoice', 'Invoice', 'A printable invoice with line items.', 'documents.html', 2),
      card('job', 'Job application', 'A formatted application letter.', 'documents.html', 3),
      card('card', 'Card', 'A greeting or visiting card.', 'documents.html', 4),
      card('collage', 'Photo collage', 'Arrange photos on one page.', 'images.html', 3),
      card('qr', 'QR code', 'Make a QR code as PNG or PDF.', 'utilities.html', 1),
      card('password', 'Password generator', 'Strong random passwords.', 'utilities.html', 2)
    ]],
    ['E-invoices', 'EN 16931, Factur-X, ZUGFeRD', [
      card('einvoice-create', 'Create e-invoice', 'Build a Factur-X or ZUGFeRD invoice.', 'einvoice.html', 1),
      card('einvoice-view', 'E-invoice XML to PDF', 'Turn an XML e-invoice into a readable PDF.', 'einvoice.html', 2),
      card('einvoice-check', 'Check an e-invoice', 'Validate an invoice file.', 'einvoice.html', 3)
    ]]
  ];
  var ALL = [];
  GROUPS.forEach(function (g) { g[2].forEach(function (t) { t.group = g[0]; ALL.push(t); }); });
  function src(t) { return t.page + '?local=1' + (t.card ? '&card=' + t.card : '') + (t.hash ? '#' + t.hash : ''); }
  function byPage(page, hash, cardN) {
    return ALL.filter(function (t) { return t.page === page && (t.hash ? t.hash === hash : t.card ? String(t.card) === String(cardN) : true); })[0] || null;
  }
  return {groups: GROUPS, all: ALL, src: src, byPage: byPage};
})();
