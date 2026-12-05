/*
 * Where each catalogue tool runs with no server. KAGAZ_OFFLINE.target(item) returns a path relative to the
 * site root (the same pages ship in the offline Studio, the desktop app and the Android app), or null when
 * the tool needs the server.
 */
window.KAGAZ_OFFLINE = (function () {
  var PDF = 'pdf-tools.html#';
  var DIRECT = {
    'PDF to DOCX': PDF + 'to-word', 'PDF to XLSX': PDF + 'to-excel', 'PDF to HTML': PDF + 'to-html', 'PDF to Markdown': PDF + 'to-markdown', 'PDF to RTF': PDF + 'to-rtf', 'Repair PDF': PDF + 'repair', 'Rasterize PDF': PDF + 'rasterize',
    'Check PDF/A': PDF + 'check-pdfa', 'Check PDF accessibility': PDF + 'check-access', 'Verify PDF signatures': PDF + 'verify-sign', 'Set PDF viewer preferences': PDF + 'viewer-prefs', 'SVG to PDF': PDF + 'svg-to-pdf',
    'Edit PDF': 'edit-pdf.html', 'Annotate PDF': 'edit-pdf.html', 'PDF OCR': PDF + 'ocr', 'PDF to Word': PDF + 'to-word', 'PDF to Excel': PDF + 'to-excel', 'Protect PDF': PDF + 'protect', 'Unlock PDF': PDF + 'unlock', 'Add password to PDF': PDF + 'protect', 'Remove password from PDF': PDF + 'unlock',
    'Merge PDF': PDF + 'merge', 'Split PDF': PDF + 'split', 'Sign PDF': PDF + 'sign', 'Compress PDF': PDF + 'compress',
    'Compress to size (KB / MB)': PDF + 'compress', 'Fill out PDF': PDF + 'fill-form', 'Add watermark': PDF + 'watermark',
    'Add page numbers': PDF + 'page-numbers', 'PDF overlay': PDF + 'overlay', 'Crop PDF': PDF + 'crop',
    'Change PDF page size': PDF + 'page-size', 'Change PDF document information': PDF + 'metadata', 'PDF info': PDF + 'info',
    'Rearrange PDF pages': PDF + 'rearrange', 'Remove PDF pages': PDF + 'remove', 'Extract PDF images': PDF + 'extract-images',
    'Rotate PDF pages': PDF + 'rotate', 'Pages per sheet': PDF + 'n-up', 'Create booklet': PDF + 'booklet',
    'Print PDF as poster': PDF + 'poster', 'Halve PDF pages': PDF + 'halve', 'Bookmark PDF': PDF + 'bookmarks',
    'PDF to greyscale': PDF + 'greyscale', 'Invert PDF colors': PDF + 'invert', 'Flatten PDF': PDF + 'flatten',
    'Redact PDF': PDF + 'redact', 'Remove PDF metadata': PDF + 'strip-metadata', 'View as PDF': PDF + 'view',
    'Print PDF': PDF + 'view', 'PDF to images': PDF + 'to-images', 'PDF to Images': PDF + 'to-images', 'PDF to JPG': PDF + 'to-images', 'PDF to PNG': PDF + 'to-images', 'PDF to Text': PDF + 'copy-text', 'Web optimize PDF': PDF + 'compress', 'JPG to PDF': 'images.html', 'PNG to PDF': 'images.html', 'WebP to PDF': 'images.html', 'Text to PDF': 'documents.html', 'Compare PDFs': PDF + 'compare', 'Search in PDFs': PDF + 'search', 'Copy from PDF': PDF + 'copy-text',
    'Images to PDF': 'images.html', 'Photo collage': 'images.html', 'Create PDF with a camera': 'images.html'
  };
  var OFFLINE_PAGES = {'Image tools': 'images.html', 'Utilities': 'utilities.html', 'Create documents': 'documents.html', 'E-invoices': 'einvoice.html', 'Convert files': 'converters.html'};
  var SERVER_ONLY = /^(Webpage to PDF|Publisher|PUB|PS|PostScript)\b|\b(PUB|PS) to PDF$/;

  function target(item) {
    var name = item[0], label = item[2];
    if (DIRECT[name]) { return DIRECT[name]; }
    if (SERVER_ONLY.test(name)) { return null; }
    return OFFLINE_PAGES[label] || null;
  }
  return {target: target};
})();
