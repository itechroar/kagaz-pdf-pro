const test = require('node:test');
const assert = require('node:assert');
const { normalize } = require('./web.js');

test('addresses become origins', () => {
  assert.strictEqual(normalize('https://pdf.example.com/some/path?x=1'), 'https://pdf.example.com');
  assert.strictEqual(normalize('pdf.example.com'), 'https://pdf.example.com');
  assert.strictEqual(normalize('192.168.1.20:8080'), 'http://192.168.1.20:8080');
  assert.strictEqual(normalize('localhost:8080'), 'http://localhost:8080');
});

test('plain http to a public host and other schemes are refused', () => {
  assert.strictEqual(normalize('http://pdf.example.com'), null);
  assert.strictEqual(normalize('javascript:alert(1)'), null);
  assert.strictEqual(normalize('file:///etc/passwd'), null);
  assert.strictEqual(normalize(''), null);
});
