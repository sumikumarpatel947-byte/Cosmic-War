#!/usr/bin/env node
/**
 * Cosmic War build verifier.
 *
 * Checks the packaged dist/ output for:
 *  - root index.html and every locally referenced asset present,
 *  - initial-load and total payload budgets (exact MB printed),
 *  - file-count budget,
 *  - no custom full-application-screen APIs in our own code/shell/CSS,
 *  - no external URLs in our own files (only whitepaper-style doc hosts that
 *    Phaser embeds inside its own library bundle are allow-listed),
 *  - no protected third-party IP names anywhere in the build.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const MB = 1024 * 1024;
const MAX_INITIAL_BYTES = 50 * MB;
const TARGET_INITIAL_BYTES = 5 * MB;
const MAX_TOTAL_BYTES = 250 * MB;
const MAX_FILES = 1500;

const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);
const rel = (p) => path.relative(root, p).replace(/\\/g, '/');

function walk(dir) {
  const out = [];
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) stack.push(full);
      else if (ent.isFile()) out.push(full);
    }
  }
  return out.sort();
}

const TEXT_EXT = new Set(['.html', '.css', '.ts', '.js', '.mjs', '.json', '.txt', '.md', '.svg']);
const SHELL_EXT = new Set(['.html', '.css', '.ts', '.js', '.mjs', '.json', '.svg']);

const read = (p) => fs.readFileSync(p, 'utf8');

/* ------------------------------------------------------------------ */
/* 1. dist/ presence + budgets                                         */
/* ------------------------------------------------------------------ */

if (!fs.existsSync(dist) || !fs.statSync(dist).isDirectory()) {
  fail('dist/ not found — run `npm run build` before `npm run verify:build`.');
}

const distFiles = fs.existsSync(dist) ? walk(dist) : [];
const distRels = distFiles.map((f) => path.relative(dist, f).replace(/\\/g, '/'));
const sizeOf = (relPath) => fs.statSync(path.join(dist, relPath)).size;

if (!distRels.includes('index.html')) {
  fail('dist/index.html is missing (the zip must have index.html at its root).');
}

const totalBytes = distFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);

const indexHtml = distRels.includes('index.html')
  ? read(path.join(dist, 'index.html'))
  : '';

// Collect local assets referenced from index.html (plus their CSS url() deps).
const initialSet = new Set();
if (indexHtml) {
  initialSet.add('index.html');
  const refRe = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  for (const m of indexHtml.matchAll(refRe)) {
    const ref = m[1].trim();
    if (!ref || ref.startsWith('data:') || ref.startsWith('#') || /^[a-z]+:/i.test(ref)) continue;
    const clean = ref.replace(/[?#].*$/, '').replace(/^\.?\//, '');
    if (!clean) continue;
    if (!distRels.includes(clean)) {
      fail(`index.html references missing asset: ${clean}`);
      continue;
    }
    initialSet.add(clean);
  }
  for (const relPath of [...initialSet]) {
    if (!relPath.endsWith('.css')) continue;
    const css = read(path.join(dist, relPath));
    for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
      const ref = m[1].trim();
      if (!ref || ref.startsWith('data:') || /^[a-z]+:/i.test(ref) || ref.startsWith('#')) continue;
      const clean = ref.replace(/[?#].*$/, '').replace(/^\.?\//, '');
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(relPath), clean));
      if (!distRels.includes(resolved)) {
        fail(`${relPath} references missing asset: ${resolved}`);
        continue;
      }
      initialSet.add(resolved);
    }
  }
}

const initialBytes = [...initialSet]
  .filter((r) => distRels.includes(r))
  .reduce((sum, r) => sum + sizeOf(r), 0);

const mb = (bytes) => `${(bytes / MB).toFixed(3)} MB (${bytes.toLocaleString('en-US')} bytes)`;

if (initialBytes > MAX_INITIAL_BYTES) {
  fail(`Initial load is ${mb(initialBytes)} — budget is under 50 MB.`);
}
if (totalBytes > MAX_TOTAL_BYTES) {
  fail(`Total dist/ is ${mb(totalBytes)} — budget is under 250 MB.`);
}
if (distFiles.length > MAX_FILES) {
  fail(`dist/ has ${distFiles.length} files — budget is under ${MAX_FILES}.`);
}
if (initialBytes > TARGET_INITIAL_BYTES) {
  warnings.push(`Initial load ${mb(initialBytes)} exceeds the 5 MB soft target.`);
}

/* ------------------------------------------------------------------ */
/* 2. Scan sets                                                        */
/* ------------------------------------------------------------------ */

const sourceFiles = fs.existsSync(path.join(root, 'src'))
  ? walk(path.join(root, 'src')).filter((f) => TEXT_EXT.has(path.extname(f).toLowerCase()))
  : [];
const rootHtml = path.join(root, 'index.html');
if (fs.existsSync(rootHtml)) sourceFiles.push(rootHtml);

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function scan(file, check, kind) {
  const text = read(file);
  const ext = path.extname(file).toLowerCase();
  check({ file, text, ext, kind, label: rel(file) });
}

/* ------------------------------------------------------------------ */
/* 3. No custom full-application-screen APIs in our code / shell / CSS */
/* ------------------------------------------------------------------ */

const FULLSCREEN_RE = /fullscreen/i;
const fullscreenChecked = [];
for (const file of sourceFiles) {
  scan(file, ({ text, label }) => {
    fullscreenChecked.push(label);
    const m = FULLSCREEN_RE.exec(text);
    if (m) fail(`Forbidden full-application-screen reference in ${label}:${lineOf(text, m.index)}`);
  }, 'source');
}
for (const relPath of distRels) {
  if (!(relPath === 'index.html' || relPath.endsWith('.css'))) continue;
  scan(path.join(dist, relPath), ({ text, label }) => {
    fullscreenChecked.push(label);
    const m = FULLSCREEN_RE.exec(text);
    if (m) fail(`Forbidden full-application-screen reference in ${label}:${lineOf(text, m.index)}`);
  }, 'dist');
}
// The bundled Phaser engine itself mentions these APIs internally; it is not
// our shell or UI, so dist/assets/*.js is intentionally excluded from this scan.

/* ------------------------------------------------------------------ */
/* 4. No external URLs (network requests, fonts, ads, analytics, ...)  */
/* ------------------------------------------------------------------ */

const URL_RE = /https?:\/\/[^\s"'`<>)\\]+/gi;

// Hosts embedded as documentation/spec strings inside the Phaser library
// bundle only. None of these are requested by the game at runtime.
const ALLOWED_JS_URLS = [
  /^https?:\/\/(?:www\.)?phaser\.io(?:\/|$)/i,
  /^https?:\/\/github\.com\/photonstorm(?:\/|$)/i,
  /^https?:\/\/github\.com\/niklasvh(?:\/|$)/i,
  /^https?:\/\/(?:www\.)?opensource\.org(?:\/|$)/i,
  /^https?:\/\/(?:www\.)?prismjs\.com(?:\/|$)/i,
  /^https?:\/\/www\.w3\.org(?:\/|$)/i,
  /^https?:\/\/(?:www\.)?prunegames\.com(?:\/|$)/i,
  /^https?:\/\/(?:www\.)?steffe\.se(?:\/|$)/i,
];
// Inline SVG namespace identifiers are not network requests.
const ALLOWED_MARKUP_URLS = [/^http:\/\/www\.w3\.org\//i];

function allowedUrl(url, isJs) {
  const list = isJs ? ALLOWED_JS_URLS : ALLOWED_MARKUP_URLS;
  return list.some((re) => re.test(url));
}

const scannedNonJsUrls = [];
for (const file of sourceFiles) {
  scan(file, ({ text, label }) => {
    scannedNonJsUrls.push(label);
    for (const m of text.matchAll(URL_RE)) {
      if (!allowedUrl(m[0], false)) {
        fail(`External URL in ${label}:${lineOf(text, m.index)} -> ${m[0]}`);
      }
    }
  }, 'source');
}
for (const relPath of distRels) {
  const ext = path.extname(relPath).toLowerCase();
  if (!(relPath === 'index.html' || ['.css', '.svg', '.json', '.txt'].includes(ext))) continue;
  scan(path.join(dist, relPath), ({ text, label }) => {
    for (const m of text.matchAll(URL_RE)) {
      if (!allowedUrl(m[0], false)) {
        fail(`External URL in ${label}:${lineOf(text, m.index)} -> ${m[0]}`);
      }
    }
  }, 'dist');
}
let jsUrlCount = 0;
for (const relPath of distRels) {
  if (!relPath.endsWith('.js')) continue;
  scan(path.join(dist, relPath), ({ text, label }) => {
    for (const m of text.matchAll(URL_RE)) {
      jsUrlCount++;
      if (!allowedUrl(m[0], true)) {
        fail(`Non-allow-listed URL embedded in JS bundle ${label}: ${m[0]}`);
      }
    }
  }, 'dist-js');
}

/* ------------------------------------------------------------------ */
/* 5. Strict third-party IP / trademark safety                         */
/* ------------------------------------------------------------------ */

// Word-boundary match so words like "author" or "method" never trip it.
const IP_RE =
  /\b(?:marvel|avengers|doomsday|spider[-\s]?man|iron[-\s]?man|thor|doctor\s+doom|dr\.?\s*doom|thanos)\b/i;

const ipScanFiles = new Set(sourceFiles);
for (const relPath of distRels) {
  const ext = path.extname(relPath).toLowerCase();
  if (relPath === 'index.html' || SHELL_EXT.has(ext)) {
    ipScanFiles.add(path.join(dist, relPath));
  }
}
// Also inspect text assets the game itself ships (excluding vendor JS bundle
// where only the allow-listed engine code lives) — our own bundle is one file,
// so inspect it too but report separately if it ever trips.
for (const relPath of distRels) {
  if (relPath.endsWith('.js')) ipScanFiles.add(path.join(dist, relPath));
}
for (const file of ipScanFiles) {
  scan(file, ({ text, label }) => {
    const m = IP_RE.exec(text);
    if (m) {
      fail(`Restricted IP token "${m[0]}" found in ${label}:${lineOf(text, m.index)}`);
    }
  }, 'ip');
}

/* ------------------------------------------------------------------ */
/* 6. Report                                                           */
/* ------------------------------------------------------------------ */

console.log('Cosmic War — build verification');
console.log('------------------------------------------------------------');
console.log(`dist/index.html : ${distRels.includes('index.html') ? 'present' : 'MISSING'}`);
console.log(`dist files      : ${distFiles.length} (budget < ${MAX_FILES})`);
console.log(`Initial load    : ${mb(initialBytes)}  [budget < 50 MB, target < 5 MB]`);
console.log(`Total dist/     : ${mb(totalBytes)}  [budget < 250 MB]`);
console.log(`Initial assets  : ${[...initialSet].sort().join(', ') || '(none)'}`);
console.log('dist/ contents  :');
for (const relPath of distRels) {
  console.log(`  ${relPath} — ${mb(sizeOf(relPath))}`);
}
console.log(
  `Checks          : fullscreen scan (${fullscreenChecked.length} shell/source files, JS bundle excluded), ` +
    `URL scan (${scannedNonJsUrls.length} markup/source files + ${jsUrlCount} embedded doc URLs in JS allow-listed), ` +
    `IP scan (${ipScanFiles.size} files)`,
);

for (const w of warnings) console.log(`WARN  ${w}`);

if (errors.length) {
  console.error('\nFAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('\nPASS — build is compliant and within budget.');
