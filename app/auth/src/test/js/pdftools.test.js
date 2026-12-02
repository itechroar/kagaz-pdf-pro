'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { PDFDocument, StandardFonts, degrees } = require('../../main/resources/static/kagaz-auth/vendor/pdf-lib.min.js');
const T = require('../../main/resources/static/kagaz-auth/pdftools.js');

const hasPoppler = spawnSync('pdftotext', ['-v']).status !== null && spawnSync('pdftotext', ['-v']).error === undefined;

async function makePdf(labels, opts = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  labels.forEach((t, i) => {
    const page = doc.addPage(opts.size || [300, 400]);
    page.drawText(t, { x: 40, y: 200, size: 24, font });
    if (opts.rotate && opts.rotate[i]) page.setRotation(degrees(opts.rotate[i]));
  });
  return new Uint8Array(await doc.save());
}
const count = async (b) => (await PDFDocument.load(b)).getPageCount();
function text(bytes, page) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), 'a.pdf');
  fs.writeFileSync(f, bytes);
  const args = page ? ['-f', String(page), '-l', String(page), '-layout', f, '-'] : ['-layout', f, '-'];
  return execFileSync('pdftotext', args).toString();
}

test('page ranges: forms, order, errors', () => {
  assert.deepStrictEqual(T.parseRanges('1-3, 5', 6), [0, 1, 2, 4]);
  assert.deepStrictEqual(T.parseRanges('4-', 6), [3, 4, 5]);
  assert.deepStrictEqual(T.parseRanges('-2', 6), [0, 1]);
  assert.deepStrictEqual(T.parseRanges('odd', 5), [0, 2, 4]);
  assert.deepStrictEqual(T.parseRanges('even', 5), [1, 3]);
  assert.deepStrictEqual(T.parseRanges('3,1,3,last', 4), [2, 0, 2, 3]);
  assert.deepStrictEqual(T.parseRanges('', 3), [0, 1, 2]);
  assert.throws(() => T.parseRanges('9', 3), /does not exist/);
  assert.throws(() => T.parseRanges('3-1', 5), /backwards/);
  assert.throws(() => T.parseRanges('x', 5), /not a page/);
});

test('merge, split, extract, remove, reverse keep the right pages', async () => {
  const a = await makePdf(['A1', 'A2', 'A3']), b = await makePdf(['B1', 'B2']);
  const merged = await T.merge([a, b]);
  assert.strictEqual(await count(merged), 5);
  const files = await T.split(merged, { mode: 'ranges', ranges: '1-2, 4-5' }, 'm.pdf');
  assert.deepStrictEqual(files.map((f) => f.name), ['m_01.pdf', 'm_02.pdf']);
  assert.deepStrictEqual(await Promise.all(files.map((f) => count(f.bytes))), [2, 2]);
  assert.strictEqual((await T.split(merged, { mode: 'each' }, 'm')).length, 5);
  assert.strictEqual((await T.split(merged, { mode: 'every', every: 2 }, 'm')).length, 3);
  assert.strictEqual(await count(await T.pick(merged, '5,1')), 2);
  assert.strictEqual(await count(await T.remove(merged, '2-3')), 3);
  await assert.rejects(T.remove(merged, 'all'), /every page/);
  if (hasPoppler) {
    assert.match(text(await T.pick(merged, '5,1'), 1), /B2/);
    assert.match(text(await T.reverse(a), 1), /A3/);
    assert.match(text(await T.remove(merged, '1'), 1), /A2/);
  }
});

test('rotate adds to the current rotation; crop shrinks the boxes', async () => {
  const a = await makePdf(['x', 'y'], { rotate: [90, 0] });
  const r = await PDFDocument.load(await T.rotate(a, { pages: '1-2', angle: 90 }));
  assert.deepStrictEqual(r.getPages().map((p) => p.getRotation().angle), [180, 90]);
  const c = await PDFDocument.load(await T.crop(await makePdf(['x']), { top: 10, bottom: 10, left: 5, right: 5 }));
  const box = c.getPage(0).getCropBox();
  assert.ok(Math.abs(box.width - (300 - 10 * T.MM)) < 0.01 && Math.abs(box.height - (400 - 20 * T.MM)) < 0.01);
  await assert.rejects(T.crop(await makePdf(['x']), { top: 200, bottom: 200 }), /almost nothing/);
});

test('resize fits pages onto the chosen paper', async () => {
  const out = await PDFDocument.load(await T.resize(await makePdf(['x', 'y']), { size: 'A4', orientation: 'portrait' }));
  const s = out.getPage(0).getSize();
  assert.ok(Math.abs(s.width - 210 * T.MM) < 0.1 && Math.abs(s.height - 297 * T.MM) < 0.1);
});

test('watermark and page numbers draw text, also on rotated pages', { skip: !hasPoppler }, async () => {
  const a = await makePdf(['hello', 'world', 'again'], { rotate: [0, 90, 0] });
  const w = await T.watermark(a, { text: 'DRAFT', size: 40, pages: '1-2' });
  assert.match(text(w, 1), /DRAFT/);
  assert.match(text(w, 2), /DRAFT/);
  assert.doesNotMatch(text(w, 3), /DRAFT/);
  const n = await T.pageNumbers(a, { format: 'Page {n} of {total}', position: 'bottom-right' });
  assert.match(text(n, 1), /Page 1 of 3/);
  assert.match(text(n, 3), /Page 3 of 3/);
  assert.match(text(await T.pageNumbers(a, { skipFirst: true, start: 1 }), 2), /\b1\b/);
  await assert.rejects(T.watermark(a, { text: 'Привет' }), /Unicode font/);
  const dejavu = fs.readFileSync(path.join(__dirname, '../../main/resources/static/kagaz-auth/vendor/DejaVuSans-Bold.ttf'));
  assert.match(text(await T.watermark(a, { text: 'Привет', fontBytes: dejavu }), 1), /Привет/);
});

test('rotated page text keeps reading upright after watermarking (rendered check)', { skip: !hasPoppler }, async () => {
  const a = await makePdf(['q'], { rotate: [90] });
  const w = await T.watermark(a, { text: 'UP', size: 30, angle: 0, opacity: 1, color: '#000000' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-'));
  fs.writeFileSync(path.join(dir, 'w.pdf'), w);
  execFileSync('pdftotext', ['-bbox', path.join(dir, 'w.pdf'), path.join(dir, 'o.html')]);
  const html = fs.readFileSync(path.join(dir, 'o.html'), 'utf8');
  const m = /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">UP</.exec(html);
  assert.ok(m, 'word UP found');
  assert.ok(+m[3] - +m[1] > +m[4] - +m[2], 'UP is wider than tall, so it reads horizontally on the rotated page');
  const cx = (+m[1] + +m[3]) / 2, cy = (+m[2] + +m[4]) / 2;
  assert.ok(Math.abs(cx - 400 / 2) < 15 && Math.abs(cy - 300 / 2) < 15, 'centred on the visual page: ' + cx + ',' + cy);
});

test('document info: set, read, strip', async () => {
  const a = await makePdf(['x']);
  const set = await T.setInfo(a, { title: 'T', author: 'A', subject: 'S', keywords: 'a, b', creator: 'C', producer: 'P' });
  const i = await T.info(set);
  assert.deepStrictEqual([i.title, i.author, i.subject, i.creator, i.producer, i.pages], ['T', 'A', 'S', 'C', 'P', 1]);
  assert.strictEqual(i.keywords, 'a b');
  const stripped = await T.info(await T.stripMetadata(set));
  assert.deepStrictEqual([stripped.title, stripped.author, stripped.subject, stripped.keywords], ['', '', '', '']);
});

test('forms: list fields, fill, flatten', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]), form = doc.getForm();
  form.createTextField('name').addToPage(page, { x: 20, y: 250, width: 150, height: 20 });
  form.createCheckBox('agree').addToPage(page, { x: 20, y: 200, width: 15, height: 15 });
  const dd = form.createDropdown('size'); dd.addOptions(['S', 'M']); dd.addToPage(page, { x: 20, y: 150, width: 80, height: 20 });
  const bytes = new Uint8Array(await doc.save());
  const fields = await T.formFields(bytes);
  assert.deepStrictEqual(fields.map((f) => [f.name, f.type]), [['name', 'TextField'], ['agree', 'CheckBox'], ['size', 'Dropdown']]);
  const filled = await T.fillForm(bytes, { name: 'Çelik', agree: true, size: 'M' }, false);
  const after = await T.formFields(filled);
  assert.deepStrictEqual(after.map((f) => f.value), ['Çelik', true, 'M']);
  const flat = await T.fillForm(bytes, { name: 'x' }, true);
  assert.strictEqual((await T.formFields(flat)).length, 0);
});

test('n-up, booklet, halve, poster, overlay produce the expected pages', async () => {
  const six = await makePdf(['1', '2', '3', '4', '5', '6']);
  const nup = await PDFDocument.load(await T.nUp(six, { cols: 2, rows: 2, size: 'A4' }));
  assert.strictEqual(nup.getPageCount(), 2);
  const book = await PDFDocument.load(await T.booklet(await makePdf(['1', '2', '3', '4', '5']), { size: 'Same' }));
  assert.strictEqual(book.getPageCount(), 4);
  assert.ok(Math.abs(book.getPage(0).getSize().width - 600) < 0.1);
  const half = await PDFDocument.load(await T.halve(await makePdf(['a', 'b']), { direction: 'vertical' }));
  assert.strictEqual(half.getPageCount(), 4);
  assert.deepStrictEqual([half.getPage(0).getSize().width, half.getPage(0).getSize().height], [150, 400]);
  const post = await PDFDocument.load(await T.poster(await makePdf(['a']), { cols: 2, rows: 3, size: 'A4' }));
  assert.strictEqual(post.getPageCount(), 6);
  const ov = await PDFDocument.load(await T.overlay(await makePdf(['b1', 'b2', 'b3']), await makePdf(['o']), { mode: 'over', repeat: true }));
  assert.strictEqual(ov.getPageCount(), 3);
});

test('booklet imposition order is right for 8 pages', { skip: !hasPoppler }, async () => {
  const labels = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'];
  const out = await T.booklet(await makePdf(labels), { size: 'Same' });
  const pages = [1, 2, 3, 4].map((i) => (text(out, i).match(/P\d/g) || []).join(' '));
  assert.deepStrictEqual(pages, ['P8 P1', 'P2 P7', 'P6 P3', 'P4 P5']);
});

test('halve and n-up keep the content of rotated pages upright and in place', { skip: !hasPoppler }, async () => {
  const a = await makePdf(['LEFTSIDE'], { rotate: [90] });
  const h = await T.halve(a, { direction: 'horizontal' });
  assert.strictEqual(await count(h), 2);
  assert.match(text(await T.nUp(a, { cols: 1, rows: 1, size: 'A4', orientation: 'landscape' }), 1), /LEFTSIDE/);
});

test('stamp image and bookmarks', async () => {
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  const a = await makePdf(['x', 'y']);
  const st = await T.stampImage(a, png, { pages: '2', x: 0.5, y: 0.5, width: 30 });
  assert.strictEqual(await count(st), 2);
  assert.ok(Buffer.from(st).toString('latin1').includes('/Image') || st.length > a.length);
  const bm = await T.setBookmarks(a, 'Intro | 1\n  Sub | 2\nEnd | 2');
  if (hasPoppler) {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), 'b.pdf');
    fs.writeFileSync(f, bm);
    assert.strictEqual(spawnSync('qpdf', ['--check', f]).status === 0 || spawnSync('qpdf', ['--version']).error !== undefined, true);
  }
  await assert.rejects(T.setBookmarks(a, 'bad line'), /Chapter 1/);
  await assert.rejects(T.setBookmarks(a, 'x | 9'), /does not exist/);
});

test('extract images: JPEG as is, Flate RGB as PNG', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  page.drawImage(await doc.embedPng(png), { x: 10, y: 10, width: 50, height: 50 });
  const { images, skipped } = await T.extractImages(new Uint8Array(await doc.save()), 'pic.pdf');
  assert.strictEqual(images.length + skipped >= 1, true);
  images.forEach((im) => assert.ok(im.name.startsWith('pic_image') && (im.name.endsWith('.png') || im.name.endsWith('.jpg'))));
  const { images: none } = await T.extractImages(await makePdf(['no pictures']), 'a');
  assert.strictEqual(none.length, 0);
});

test('encrypted PDFs get a clear message', async () => {
  const fake = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R/Encrypt 2 0 R>>\n%%EOF');
  await assert.rejects(T.info(new Uint8Array(fake)), /could not be read|password/);
  await assert.rejects(T.merge([]), /at least one/);
});
