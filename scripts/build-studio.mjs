// Builds website/studio (Kagaz Studio) from the app's browser-side tools: the same pages and
// scripts the server serves, rewritten to relative paths and stripped of everything that needs a
// server, plus a service worker so the site keeps working with no connection.
//
// Usage: node scripts/build-studio.mjs [outDir]   (default website/studio)
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';

const STATIC = 'app/auth/src/main/resources/static';
const out = process.argv[2] || 'website/studio';
const hub = join('website', 'studio-src');

const PAGES = [
  ['workspace.html', 'Workspace'],
  ['tools.html', 'All tools'],
  ['pdf-tools.html', 'PDF tools'],
  ['edit-pdf.html', 'Edit PDF'],
  ['converters.html', 'Convert files'],
  ['einvoice.html', 'E-invoices'],
  ['images.html', 'Image tools'],
  ['documents.html', 'Create documents'],
  ['utilities.html', 'Utilities']
];
const SCRIPTS = [
  'tools-data.js', 'tools-offline.js', 'local-mode.js', 'activity.js', 'workspace-tools.js', 'workspace.js', 'workspace.css', 'i3mitrakosh.svg', 'tools-page.js', 'pdftools.js', 'pdfraster.js', 'pdfextras.js', 'editpdf.js', 'editpdf.css', 'pdf-tools-page.js', 'xmlmini.js', 'einvoice.js', 'einvoice-page.js', 'converters.js', 'converters-page.js', 'ofd.js', 'images.js', 'documents.js', 'utilities.js', 'qrcode-generator.js', 'auth.css'
];
const VENDOR = ['fflate.js', 'pdf-lib.min.js', 'pdf.min.js', 'pdf.worker.min.js', 'libheif-bundle.js', 'fontkit.umd.min.js', 'DejaVuSans.ttf', 'DejaVuSans-Bold.ttf', 'qpdf.js', 'qpdf.wasm'];

function fail(msg) { console.error('build-studio: ' + msg); process.exit(1); }

function nav(active) {
  const links = PAGES.map(([file, label]) => `<a${file === active ? ' class="on"' : ''} href="${file}">${label}</a>`).join('');
  return `<nav class="topnav"><b>Kagaz Studio</b><a href="index.html">Home</a>${links}</nav>`;
}

function page(file) {
  let html = readFileSync(join(STATIC, file), 'utf8');
  const navLine = html.match(/<nav class="topnav"[\s\S]*?<\/nav>/);
  if (navLine) { html = html.replace(navLine[0], nav(file)); }
  else if (file !== 'workspace.html') { fail(`${file}: no nav found`); }
  html = html.replace(/<script src="\/kagaz-auth\/(session|toolsnav)\.js"><\/script>/g, '');
  html = html.replace(/(href|src)="\/kagaz-auth\//g, '$1="kagaz-auth/');
  if (file === 'utilities.html') {
    const start = html.indexOf('<div class="card" data-server="1"><h1>Webpage to PDF</h1>');
    const end = html.indexOf('</div>', html.indexOf('The server fetches the page')) + '</div>'.length;
    if (start < 0 || end < start) { fail('utilities.html: Webpage to PDF card not found'); }
    html = html.slice(0, start) + html.slice(end);
  }
  html = html.replace(/<div class="card" data-server="1">[\s\S]*?<\/p><\/div>\n?/g, '');
  html = html.replace(/ ?<button id="vofficial"[^>]*>[^<]*<\/button>/g, '');
  html = html.replace(/<script src="(?:\/)?kagaz-auth\/server-convert\.js"><\/script>/g, '');
  html = html.replace('<script src="kagaz-auth/tools-links.js"></script>', '<script src="kagaz-auth/studio-flag.js"></script>');
  if (/="\/(?!\/)/.test(html)) { fail(`${file}: absolute path left after rewriting`); }
  return html.replace('</body>', '<script src="kagaz-auth/studio-register.js"></script></body>');
}

function utilitiesScript() {
  const src = readFileSync(join(STATIC, 'kagaz-auth/utilities.js'), 'utf8');
  const cut = src.indexOf("  $('wgo').addEventListener");
  if (cut < 0) { fail('utilities.js: Webpage to PDF handler not found'); }
  return src.slice(0, cut) + '})();\n';
}

function files(dir) {
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : [p]; });
}

rmSync(out, {recursive: true, force: true});
mkdirSync(join(out, 'kagaz-auth/vendor'), {recursive: true});
for (const f of SCRIPTS) {
  if (f === 'utilities.js') { writeFileSync(join(out, 'kagaz-auth', f), utilitiesScript()); } else { cpSync(join(STATIC, 'kagaz-auth', f), join(out, 'kagaz-auth', f)); }
}
for (const f of VENDOR) { cpSync(join(STATIC, 'kagaz-auth/vendor', f), join(out, 'kagaz-auth/vendor', f)); }
cpSync(join(STATIC, 'kagaz-auth/vendor/ocr'), join(out, 'kagaz-auth/vendor/ocr'), {recursive: true});
for (const [file] of PAGES) { writeFileSync(join(out, file), page(file)); }
for (const f of readdirSync(hub)) { cpSync(join(hub, f), join(out, f)); }
cpSync(join(hub, 'studio-register.js'), join(out, 'kagaz-auth/studio-register.js'));
rmSync(join(out, 'studio-register.js'));
cpSync(join(hub, 'studio-flag.js'), join(out, 'kagaz-auth/studio-flag.js'));
rmSync(join(out, 'studio-flag.js'));
const pdfjsWorker = readFileSync(join(out, 'kagaz-auth/vendor/pdf.worker.min.js'));
if (!pdfjsWorker.length) { fail('pdf.js worker is empty'); }

const all = files(out).map((p) => relative(out, p).split('\\').join('/')).filter((p) => p !== 'sw.js').sort();
const precache = all.filter((p) => !p.startsWith('kagaz-auth/vendor/ocr/'));
const version = createHash('sha256').update(all.map((p) => p + readFileSync(join(out, p)).length).join('|')).digest('hex').slice(0, 12);
const sw = readFileSync(join(hub, 'sw.js'), 'utf8').replace('__VERSION__', version).replace('__FILES__', JSON.stringify(['./', ...precache]));
writeFileSync(join(out, 'sw.js'), sw);
console.log(`build-studio: ${all.length} files, cache ${version}, ${out}`);
