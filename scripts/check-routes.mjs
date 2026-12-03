// Fails when a page, nav list or tab points at a file that is not shipped.
// Server routes (the API, login callbacks) and the editor's own single-page routes are not files, so
// only paths that look like static assets or .html pages are checked.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const AUTH = 'app/auth/src/main/resources/static';
const AI = 'app/ai/src/main/resources/static';
// Each site is served from every directory listed; the AI module adds its own pages to the app's root.
const SITES = [[AUTH, AI], ['website']];
// Written at deploy time by .github/workflows/pages.yml and scripts/build-studio.mjs, not committed.
const GENERATED = /^(\.\.\/)?studio\/|^(tools-data|tools-page)\.js$/;
const SERVER_ROUTE = /^\/(swagger-ui|api|oauth2|login\/oauth2)\//;
const STATIC_EXT = /\.(html|js|css|svg|png|jpg|ico|json|webmanifest|ttf|woff2?)$/i;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (name === 'vendor' || name === 'studio' || name === 'node_modules') continue;
    if (statSync(file).isDirectory()) walk(file, out); else out.push(file);
  }
  return out;
}

function resolves(roots, from, ref) {
  const clean = ref.split('#')[0].split('?')[0];
  if (!clean) return true;
  if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(clean)) return true;
  if (!STATIC_EXT.test(clean) || GENERATED.test(clean) || SERVER_ROUTE.test(clean)) return true;
  if (clean.startsWith('/')) return roots.some((root) => existsSync(join(root, clean)));
  return existsSync(normalize(join(dirname(from), clean)));
}

const problems = [];
for (const roots of SITES) {
  for (const file of roots.flatMap((root) => walk(root)).filter((f) => f.endsWith('.html') && !f.includes('studio-src'))) {
    const html = readFileSync(file, 'utf8');
    for (const m of html.matchAll(/\b(?:href|src|action)="([^"]*)"/g)) {
      if (!resolves(roots, file, m[1])) problems.push(`${relative('.', file)}: ${m[1]}`);
    }
  }
}

const quoted = (file) => [...readFileSync(file, 'utf8').matchAll(/'(\/[A-Za-z0-9_\-./]+\.html)'/g)].map((m) => m[1]);
for (const file of [`${AUTH}/kagaz-auth/adminnav.js`, 'desktop-admin/src/tabs.js']) {
  for (const ref of quoted(file)) if (![AUTH, AI].some((root) => existsSync(join(root, ref)))) problems.push(`${file}: ${ref}`);
}

globalThis.window = {};
require(join(process.cwd(), AUTH, 'kagaz-auth/tools-data.js'));
require(join(process.cwd(), AUTH, 'kagaz-auth/tools-offline.js'));
for (const [, items] of globalThis.window.KAGAZ_TOOLS) {
  for (const item of items) {
    const target = globalThis.window.KAGAZ_OFFLINE.target(item);
    if (target && !existsSync(join(AUTH, target.split('#')[0]))) problems.push(`offline target of "${item[0]}": ${target}`);
  }
}

if (problems.length) {
  console.error(`${problems.length} broken route(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('all routes resolve');
