'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { webUrl, detectBrowsers, launchArgs } = require('../src/browsers');

test('the web link carries the server being managed', () => {
  assert.ok(webUrl('https://pdf.example.com').endsWith('/web/?server=https%3A%2F%2Fpdf.example.com'));
  assert.ok(webUrl('').endsWith('/web/'));
});

test('Windows browsers are found under Program Files and the user profile', () => {
  const have = new Set(['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Users\\a\\AppData\\Local\\BraveSoftware\\Brave-Browser\\Application\\brave.exe']);
  const found = detectBrowsers({ platform: 'win32', exists: (p) => have.has(p), which: () => null, env: { PROGRAMFILES: 'C:\\Program Files', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' } });
  assert.deepStrictEqual(found.map((b) => b.name), ['Google Chrome', 'Brave']);
});

test('macOS browsers start through open -a', () => {
  const found = detectBrowsers({ platform: 'darwin', exists: (p) => p === '/Applications/Firefox.app' || p === '/Applications/Safari.app', which: () => null, env: { HOME: '/Users/a' } });
  assert.deepStrictEqual(found.map((b) => [b.name, b.command, b.args]), [['Mozilla Firefox', 'open', ['-a', 'Firefox']], ['Safari', 'open', ['-a', 'Safari']]]);
});

test('Linux browsers are the first matching command on PATH', () => {
  const found = detectBrowsers({ platform: 'linux', exists: () => false, which: (c) => (c === 'chromium-browser' || c === 'firefox' ? `/usr/bin/${c}` : null) });
  assert.deepStrictEqual(found.map((b) => [b.name, b.command]), [['Chromium', '/usr/bin/chromium-browser'], ['Mozilla Firefox', '/usr/bin/firefox']]);
});

test('only web addresses are launched', () => {
  assert.deepStrictEqual(launchArgs({ args: ['-a', 'Safari'] }, 'https://x.test/'), ['-a', 'Safari', 'https://x.test/']);
  assert.throws(() => launchArgs({ args: [] }, 'file:///etc/passwd'));
  assert.throws(() => launchArgs({ args: [] }, '--remote-debugging-port=1'));
});
