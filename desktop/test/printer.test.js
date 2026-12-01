'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const P = require('../src/printer');

test('Windows install script quotes paths and names the built-in PostScript driver', () => {
  const script = P.windowsInstallScript("C:\\Users\\O'Neil\\printer\\job.ps");
  assert.ok(script.includes("'C:\\Users\\O''Neil\\printer\\job.ps'"));
  assert.ok(script.includes("-DriverName 'Microsoft PS Class Driver'") && script.includes("-Name 'Kagaz PDF'"));
  assert.ok(P.windowsRemoveScript('C:\\x\\job.ps').includes('Remove-Printer -Name'));
  assert.ok(P.powershellArgs('x').includes('-NonInteractive'));
});

test('print jobs are recognised by the PostScript header, also after a PJL preamble', () => {
  assert.ok(P.isPostScript(Buffer.from('%!PS-Adobe-3.0\n')));
  assert.ok(P.isPostScript(Buffer.from('\x1b%-12345X@PJL JOB\n%!PS-Adobe-3.0\n', 'latin1')));
  assert.ok(!P.isPostScript(Buffer.from('%PDF-1.7')));
});

test('Ghostscript runs sandboxed and output names sort by time', () => {
  const args = P.gsArgs('in.ps', 'out.pdf');
  assert.strictEqual(args[0], '-dSAFER');
  assert.deepStrictEqual(args.slice(-3), ['-o', 'out.pdf', 'in.ps']);
  assert.strictEqual(P.outputName(new Date(2026, 11, 1, 9, 5, 7)), 'print-20261201-090507.pdf');
});

test('the macOS service script copies the PDF it is given and is valid shell', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kagaz-mac-'));
  const out = path.join(dir, "it's out");
  const script = path.join(dir, 'service');
  fs.writeFileSync(script, P.macServiceScript(out), { mode: 0o755 });
  const pdf = path.join(dir, 'in.pdf');
  fs.writeFileSync(pdf, '%PDF-1.4');
  execFileSync('sh', ['-n', script]);
  const open = path.join(dir, 'open'); fs.writeFileSync(open, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  execFileSync('sh', [script, '1', 'me', 'Title', '', pdf], { env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH } });
  const printed = fs.readdirSync(out);
  assert.strictEqual(printed.length, 1);
  assert.ok(/^print-\d{8}-\d{6}\.pdf$/.test(printed[0]));
  assert.throws(() => execFileSync('sh', [script, '1', 'me', 'Title', '', path.join(dir, 'missing.pdf')], { stdio: 'ignore' }));
});

test('waitUntilSettled resolves only after the size stops changing', async () => {
  const sizes = [0, 10, 20, 20, 20, 20, 20, 20];
  let i = 0;
  const started = Date.now();
  const size = await P.waitUntilSettled('x', 80, 5000, () => sizes[Math.min(i++, sizes.length - 1)]);
  assert.strictEqual(size, 20);
  assert.ok(i >= 4 && Date.now() - started >= 80);
  await assert.rejects(P.waitUntilSettled('x', 50, 150, () => i++), /did not finish/);
});

test('printer is only available on Windows and macOS', async () => {
  await assert.rejects(P.install(P.printerPaths(os.tmpdir() + '/kagaz-x'), 'linux', os.tmpdir()), /Windows and macOS/);
});
