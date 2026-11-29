window.KAGAZ_TOOLS = (function () {
  // s: a = own tool in the app, c = done with the Convert tool, p = not built yet.
  var A = 'a', C = 'c', P = 'p';
  var NOT_TO = ['Publisher', 'HEIC', 'PUB', 'UDF', 'OFD', 'PS'];
  var NOT_FROM = ['SVG', 'ODS'];
  var CATS = [
    ['Frequently used', [['Merge PDF', A], ['Split PDF', A], ['Compress PDF', A], ['Compress to size (KB / MB)', A], ['Edit PDF', A], ['Sign PDF', A], ['PDF converter', C], ['Images to PDF', C], ['PDF to images', C]]],
    ['Create', [['Create PDF', C], ['Write PDF', P], ['Create PDF with a camera', A, 'Image tools'], ['Straighten scans', P], ['Webpage to PDF', A, 'Utilities'], ['HTML file to PDF', C], ['Images to PDF', C], ['Photo collage', A, 'Image tools'], ['Create card', P], ['Create PDF form', A, 'Form editor'], ['Job application', P], ['Generate QR code', A, 'Utilities']]],
    ['Invoices', [['Create invoice', P], ['Create invoice visually', P], ['Create electronic invoice', P], ['PDF invoice to e-invoice', P], ['XML e-invoice to PDF', P], ['Validate e-invoice', P]]],
    ['Edit', [['Edit PDF', A], ['Annotate PDF', A], ['Fill out PDF', A, 'Form editor'], ['Make PDF fillable', A, 'Auto form detection'], ['Add watermark', A], ['Add page numbers', A], ['PDF overlay', A], ['Crop PDF', A], ['Change PDF page size', A], ['Change PDF document information', A], ['PDF info', A]]],
    ['Organize', [['Merge PDF', A], ['Assemble PDF', A, 'Multi tool'], ['Split PDF', A], ['Rearrange PDF pages', A], ['Remove PDF pages', A], ['Extract PDF images', A], ['Rotate PDF pages', A], ['Pages per sheet', A], ['Print PDF', A, 'In the viewer'], ['Create booklet', A], ['Print PDF as poster', A, 'Split: poster'], ['Halve PDF pages', A, 'Split: poster 2 x 1'], ['Bookmark PDF', A, 'Edit table of contents'], ['Copy from PDF', A, 'Extract pages']]],
    ['Optimize & repair', [['Compress PDF', A], ['PDF to greyscale', A, 'Compress option'], ['Invert PDF colors', A], ['Web optimize PDF', A, 'Compress option'], ['PDF OCR', A], ['Repair PDF', A], ['Rasterize PDF', P], ['Flatten PDF', A], ['PDF to PDF/A', C]]],
    ['Security & privacy', [['Protect PDF', A], ['Unlock PDF', A], ['Sign PDF', A], ['Redact PDF', A], ['Remove PDF metadata', A, 'Sanitize'], ['Flatten PDF', A], ['Generate password', A, 'Utilities']]],
    ['View & check', [['View as PDF', A], ['Compare PDFs', A], ['Search in PDFs', A, 'In the viewer'], ['Check PDF/A', P], ['Check PDF accessibility', A], ['Verify PDF signatures', A], ['Set PDF viewer preferences', P]]],
    ['Convert to PDF', ['Word', 'PowerPoint', 'Excel', 'Publisher', 'Images', 'JPG', 'PNG', 'WebP', 'HEIC', 'SVG', 'TIFF', 'DOCX', 'PPTX', 'XLSX', 'DOC', 'PPT', 'XLS', 'ODT', 'ODG', 'ODS', 'ODP', 'Text', 'RTF', 'EPUB', 'PS', 'Markdown', 'PUB', 'UDF', 'OFD', 'EML'].map(function (n) { return [n + ' to PDF', NOT_TO.indexOf(n) === -1 ? C : P]; })],
    ['Convert from PDF', ['Word', 'PowerPoint', 'Excel', 'Images', 'JPG', 'PNG', 'SVG', 'TIFF', 'DOCX', 'PPTX', 'XLSX', 'ODT', 'ODS', 'ODP', 'Text', 'RTF', 'EPUB', 'HTML', 'Markdown', 'PDF/A'].map(function (n) { return ['PDF to ' + n, NOT_FROM.indexOf(n) === -1 ? C : P]; })],
    ['Convert images', [['Compress images', A, 'Image tools'], ['HEIC to JPG', P], ['HEIC to PNG', P], ['WebP to JPG', A, 'Image tools'], ['WebP to PNG', A, 'Image tools'], ['SVG to JPG', A, 'Image tools'], ['SVG to PNG', A, 'Image tools']]],
    ['Desktop', [['PDF creator (virtual printer)', P], ['PDF printer', P], ['PDF reader', A, 'Read / View PDF']]]
  ];
  var ROUTES = {"Merge PDF": "merge", "Split PDF": "split", "Compress PDF": "compress", "Compress to size (KB / MB)": "compress-to-size", "Edit PDF": "pdf-text-editor", "Sign PDF": "sign", "Annotate PDF": "annotate", "Fill out PDF": "form-fill", "Make PDF fillable": "auto-form-detection", "Add watermark": "watermark", "Add page numbers": "add-page-numbers", "PDF overlay": "overlay-pdfs", "Crop PDF": "crop", "Change PDF page size": "scale-pages", "Change PDF document information": "change-metadata", "PDF info": "get-pdf-info", "Assemble PDF": "multi-tool", "Rearrange PDF pages": "reorganize-pages", "Remove PDF pages": "remove-pages", "Extract PDF images": "extract-images", "Rotate PDF pages": "rotate", "Pages per sheet": "page-layout", "Create booklet": "booklet-imposition", "Bookmark PDF": "edit-table-of-contents", "Copy from PDF": "extract-pages", "PDF to greyscale": "compress", "Invert PDF colors": "replace-color", "Web optimize PDF": "compress", "PDF OCR": "ocr", "Repair PDF": "repair", "Flatten PDF": "flatten", "Protect PDF": "add-password", "Unlock PDF": "remove-password", "Redact PDF": "redact", "Remove PDF metadata": "sanitize", "View as PDF": "read", "Compare PDFs": "compare", "Search in PDFs": "read", "Check PDF accessibility": "check-accessibility", "Verify PDF signatures": "validate-signature", "Create PDF form": "form-fill", "PDF reader": "read", "Create PDF with a camera": "images.html", "Photo collage": "images.html", "Compress images": "images.html", "WebP to JPG": "images.html", "WebP to PNG": "images.html", "SVG to JPG": "images.html", "SVG to PNG": "images.html", "Webpage to PDF": "utilities.html", "Generate QR code": "utilities.html", "Generate password": "utilities.html", "Print PDF": "read", "Print PDF as poster": "split", "Halve PDF pages": "split"};
  CATS.forEach(function (cat) {
    cat[1].forEach(function (it) {
      if (it[1] === 'a') { it[3] = ROUTES[it[0]] || null; }
      if (it[1] === 'c') { it[3] = 'convert'; }
    });
  });
  return CATS;
})();
