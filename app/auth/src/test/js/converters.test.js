const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const base = path.resolve(__dirname, '../../main/resources/static/kagaz-auth/');
const C = require(path.join(base, 'converters.js'));
const fflate = require(path.join(base, 'vendor/fflate.js'));
const PDFLib = require(path.join(base, 'vendor/pdf-lib.min.js'));

const udf = (text) => fflate.zipSync({'content.xml': new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?><template format_id="1.8"><content><![CDATA[${text}]]></content><properties><pageFormat/></properties></template>`)});

test('UDF text is read from content.xml', () => {
  assert.strictEqual(C.udfText(udf('Merhaba\nDunya <&>')), 'Merhaba\nDunya <&>');
});

test('non-UDF input is refused with a clear message', () => {
  assert.throws(() => C.udfText(new TextEncoder().encode('hello')), /not a UDF/);
  assert.throws(() => C.udfText(fflate.zipSync({'other.txt': new Uint8Array([1])})), /content.xml is missing/);
});

test('UDF converts to a PDF and long text flows onto more pages', async () => {
  const long = Array.from({length: 120}, (_, i) => 'Line ' + i + ' ' + 'word '.repeat(20)).join('\n');
  const pdf = await C.udfToPdf(udf(long), 'doc');
  const doc = await PDFLib.PDFDocument.load(pdf);
  assert.ok(doc.getPageCount() > 1);
});

test('rows and columns are rebuilt from positioned text', () => {
  const items = [
    {str: 'Item', x: 10, y: 100, w: 20}, {str: 'Qty', x: 100, y: 100, w: 15}, {str: 'Price', x: 160, y: 100, w: 25},
    {str: 'Pen', x: 10, y: 80, w: 15}, {str: '3', x: 100, y: 80, w: 5}, {str: '1.50', x: 160, y: 80, w: 20},
    {str: 'Big', x: 10, y: 60, w: 15}, {str: 'Book', x: 28, y: 60, w: 20}, {str: '12', x: 100, y: 61, w: 10}
  ];
  const grid = C.alignColumns(C.textToRows(items));
  assert.deepStrictEqual(grid, [['Item', 'Qty', 'Price'], ['Pen', '3', '1.50'], ['Big Book', '12', '']]);
});

test('ODS is a zip with mimetype first, stored, and typed numbers', () => {
  const ods = C.buildOds([{name: 'Page 1', rows: [['Item', 'Qty'], ['Pen & ink', '3']]}]);
  assert.strictEqual(Buffer.from(ods.slice(30, 38)).toString(), 'mimetype');
  const files = fflate.unzipSync(ods);
  assert.strictEqual(new TextDecoder().decode(files.mimetype), 'application/vnd.oasis.opendocument.spreadsheet');
  const content = new TextDecoder().decode(files['content.xml']);
  assert.ok(content.includes('office:value="3"'));
  assert.ok(content.includes('Pen &amp; ink'));
});

test('right-aligned numbers stay in the column of their header', () => {
  const items = [
    {str: 'Item', x: 10, y: 100, w: 20}, {str: 'Price', x: 160, y: 100, w: 25},
    {str: 'Pen', x: 10, y: 80, w: 15}, {str: '9.99', x: 170, y: 80, w: 15},
    {str: 'Pencil', x: 10, y: 60, w: 30}, {str: '120.00', x: 150, y: 60, w: 35}
  ];
  assert.deepStrictEqual(C.alignColumns(C.textToRows(items)), [['Item', 'Price'], ['Pen', '9.99'], ['Pencil', '120.00']]);
});

test('Turkish and Greek letters survive when a font is supplied', async () => {
  const font = require('node:fs').readFileSync(path.join(base, 'vendor/DejaVuSans.ttf'));
  const pdf = await C.udfToPdf(udf('Çalışma Öğrenci ğüşİı Ελληνικά'), 'doc', font);
  const doc = await PDFLib.PDFDocument.load(pdf);
  assert.strictEqual(doc.getPageCount(), 1);
  const plain = await C.udfToPdf(udf('Çalışma'), 'doc');
  assert.ok(pdf.length > 0 && plain.length > 0);
});

test('imagesToPdf adds an invisible text layer that maps back to the original characters', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const out = await C.imagesToPdf([{type: 'png', bytes: png, widthMm: 210, heightMm: 297, textRuns: [{text: '中华ABC', x: 20, y: 30, size: 5, width: 25}]}]);
  const raw = Buffer.from(out).toString('latin1');
  assert.ok(raw.includes('3 Tr') && raw.includes('<4E2D>'), 'render mode 3 text and a code-to-character map');
});
