'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { TABS } = require('../src/tabs');

test('the console has the admin sections plus the full user app', () => {
  assert.deepStrictEqual(TABS.map((t) => t.id), ['dashboard', 'app', 'workspace', 'users', 'tools', 'catalogue', 'pdftools', 'utilities', 'images', 'checks', 'convert', 'einvoice', 'documents', 'audit', 'developer']);
  assert.ok(TABS.every((t) => t.path.startsWith('/')));
  assert.strictEqual(TABS.find((t) => t.id === 'app').path, '/');
});
