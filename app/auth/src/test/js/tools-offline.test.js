const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '../../main/resources/static/kagaz-auth');
global.window = {};
require(path.join(dir, 'tools-data.js'));
require(path.join(dir, 'tools-offline.js'));
const pageSource = fs.readFileSync(path.join(dir, 'pdf-tools-page.js'), 'utf8');
const toolIds = new Set([...pageSource.matchAll(/\{id: '([a-z-]+)', group:/g)].map((m) => m[1]));
const items = window.KAGAZ_TOOLS.flatMap((c) => c[1]);

test('every offline PDF target names a tool the page defines', () => {
  for (const it of items) {
    const t = window.KAGAZ_OFFLINE.target(it);
    if (t && t.startsWith('pdf-tools.html#')) { assert.ok(toolIds.has(t.split('#')[1]), it[0] + ' -> ' + t); }
  }
});

test('offline pages are pages the Studio ships', () => {
  const build = fs.readFileSync(path.join(__dirname, '../../../../../scripts/build-studio.mjs'), 'utf8');
  for (const it of items) {
    const t = window.KAGAZ_OFFLINE.target(it);
    if (t) { assert.ok(build.includes("'" + t.split('#')[0] + "'"), it[0] + ' -> ' + t); }
  }
});

test('server-only tools have no offline target', () => {
  const by = (n) => items.find((i) => i[0] === n);
  for (const n of ['Webpage to PDF', 'Protect PDF', 'PDF OCR', 'Word to PDF', 'PUB to PDF', 'PS to PDF']) { assert.strictEqual(window.KAGAZ_OFFLINE.target(by(n)), null, n); }
});
