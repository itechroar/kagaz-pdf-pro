'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { locateOnPath, serverEnv } = require('./tools');

const PRINTER_NAME = 'Kagaz PDF';
const WINDOWS_DRIVER = 'Microsoft PS Class Driver';
const SETTLE_MS = 1500;

/**
 * A "print to Kagaz PDF" printer. Windows gets a real printer whose port is a file: each job lands
 * in spool/job.ps, a watcher waits for it to stop growing, and Ghostscript turns it into a PDF in the
 * output folder. macOS gets a PDF Service (the Print dialog's PDF menu), which already hands over a
 * PDF. Windows jobs share one spool file, so a second job sent before the first is converted
 * replaces it.
 */
function printerPaths(userData) {
  return { spoolDir: path.join(userData, 'printer'), spoolFile: path.join(userData, 'printer', 'job.ps'), outDir: path.join(userData, 'printed') };
}

/** PowerShell single-quoted string literal. */
function psQuote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

function windowsInstallScript(spoolFile) {
  const port = psQuote(spoolFile), name = psQuote(PRINTER_NAME), driver = psQuote(WINDOWS_DRIVER);
  return [
    "$ErrorActionPreference = 'Stop'",
    `if (-not (Get-PrinterPort -Name ${port} -ErrorAction SilentlyContinue)) { Add-PrinterPort -Name ${port} }`,
    `if (-not (Get-Printer -Name ${name} -ErrorAction SilentlyContinue)) { Add-Printer -Name ${name} -DriverName ${driver} -PortName ${port} }`,
  ].join('; ');
}

function windowsRemoveScript(spoolFile) {
  const port = psQuote(spoolFile), name = psQuote(PRINTER_NAME);
  return [
    "$ErrorActionPreference = 'Stop'",
    `if (Get-Printer -Name ${name} -ErrorAction SilentlyContinue) { Remove-Printer -Name ${name} }`,
    `if (Get-PrinterPort -Name ${port} -ErrorAction SilentlyContinue) { Remove-PrinterPort -Name ${port} }`,
  ].join('; ');
}

function powershellArgs(script) { return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script]; }

/** Shell script macOS runs for a PDF Service. The PDF is the last argument. */
function macServiceScript(outDir) {
  const dir = "'" + outDir.replace(/'/g, "'\\''") + "'";
  return [
    '#!/bin/sh',
    `out=${dir}`,
    'pdf="$(eval echo \\${$#})"',
    'case "$pdf" in *.pdf) ;; *) exit 1;; esac',
    '[ -f "$pdf" ] || exit 1',
    'mkdir -p "$out"',
    'stamp="$(date +%Y%m%d-%H%M%S)"',
    'cp "$pdf" "$out/print-$stamp.pdf" && open "$out"',
    '',
  ].join('\n');
}

function macServicePath(home) { return path.join(home, 'Library', 'PDF Services', 'Save to Kagaz PDF'); }

/** True when the bytes start like a PostScript program (also after the PJL header some drivers add). */
function isPostScript(head) {
  const text = Buffer.from(head).toString('latin1');
  const at = text.indexOf('%!');
  return at >= 0 && at < 2048;
}

function gsArgs(input, output) {
  return ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dQUIET', '-sDEVICE=pdfwrite', '-o', output, input];
}

function outputName(now) {
  const p = (n) => String(n).padStart(2, '0');
  return `print-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.pdf`;
}

/** Resolves once the file is non-empty and unchanged for settleMs; rejects after timeoutMs. */
function waitUntilSettled(file, settleMs = SETTLE_MS, timeoutMs = 120000, stat = (f) => fs.statSync(f).size) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let last = -1, since = Date.now();
    const timer = setInterval(() => {
      let size;
      try { size = stat(file); } catch { size = -1; }
      if (size !== last) { last = size; since = Date.now(); }
      else if (size > 0 && Date.now() - since >= settleMs) { clearInterval(timer); resolve(size); }
      if (Date.now() - started > timeoutMs) { clearInterval(timer); reject(new Error('The print job did not finish.')); }
    }, Math.max(20, Math.min(250, settleMs / 3)));
  });
}

function convertPostScript(input, output, env = process.env, platform = process.platform) {
  const gs = locateOnPath(platform === 'win32' ? ['gswin64c', 'gs'] : ['gs'], serverEnv(platform, env, ''), platform);
  if (!gs) return Promise.reject(new Error('Ghostscript is not installed, so print jobs cannot be turned into PDFs.'));
  return new Promise((resolve, reject) => {
    execFile(gs, gsArgs(input, output), { timeout: 5 * 60 * 1000 }, (err) => (err ? reject(err) : resolve(output)));
  });
}

function runPowershell(script) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', powershellArgs(script), { windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `PowerShell exited with ${code}`))));
  });
}

function isInstalled(paths, platform, home) {
  if (platform === 'darwin') return fs.existsSync(macServicePath(home));
  return platform === 'win32' && fs.existsSync(paths.spoolDir);
}

async function install(paths, platform, home) {
  fs.mkdirSync(paths.outDir, { recursive: true });
  if (platform === 'win32') {
    fs.mkdirSync(paths.spoolDir, { recursive: true });
    await runPowershell(windowsInstallScript(paths.spoolFile));
  } else if (platform === 'darwin') {
    const target = macServicePath(home);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, macServiceScript(paths.outDir), { mode: 0o755 });
  } else {
    throw new Error('The Kagaz PDF printer is available on Windows and macOS. On Linux, install cups-pdf and print to it.');
  }
}

async function uninstall(paths, platform, home) {
  if (platform === 'win32') await runPowershell(windowsRemoveScript(paths.spoolFile));
  else if (platform === 'darwin') fs.rmSync(macServicePath(home), { force: true });
}

/**
 * Watches the Windows spool folder. A job is copied aside once it settles, so the next one can
 * replace job.ps while this one converts; onPdf(path) gets each finished PDF, onError(err) failures.
 */
function watchSpool(paths, onPdf, onError, platform = process.platform) {
  if (platform !== 'win32') return () => {};
  fs.mkdirSync(paths.spoolDir, { recursive: true });
  fs.mkdirSync(paths.outDir, { recursive: true });
  let busy = false, again = false;
  async function drain() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      do {
        again = false;
        if (!fs.existsSync(paths.spoolFile)) continue;
        await waitUntilSettled(paths.spoolFile);
        const head = Buffer.alloc(2048);
        const fd = fs.openSync(paths.spoolFile, 'r');
        const n = fs.readSync(fd, head, 0, head.length, 0);
        fs.closeSync(fd);
        if (!isPostScript(head.subarray(0, n))) { fs.rmSync(paths.spoolFile, { force: true }); continue; }
        const job = path.join(paths.spoolDir, `job-${Date.now()}.ps`);
        fs.renameSync(paths.spoolFile, job);
        const out = path.join(paths.outDir, outputName(new Date()));
        try { await convertPostScript(job, out); onPdf(out); } finally { fs.rmSync(job, { force: true }); }
      } while (again);
    } catch (e) { onError(e); } finally { busy = false; }
  }
  const watcher = fs.watch(paths.spoolDir, (event, name) => { if (!name || name === 'job.ps') drain(); });
  return () => watcher.close();
}

module.exports = { PRINTER_NAME, printerPaths, psQuote, windowsInstallScript, windowsRemoveScript, powershellArgs, macServiceScript, macServicePath, isPostScript, gsArgs, outputName, waitUntilSettled, convertPostScript, isInstalled, install, uninstall, watchSpool };
