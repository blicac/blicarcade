'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SW_PATH = path.join(DIST, 'sw.js');

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(DIST)) {
  fail('dist/ directory does not exist. Run "npm run build" first.');
}

if (!fs.existsSync(SW_PATH)) {
  fail('dist/sw.js is missing.');
}

if (!fs.existsSync(path.join(DIST, '_headers'))) {
  fail('dist/_headers is missing.');
}

const swSource = fs.readFileSync(SW_PATH, 'utf8');
const arrayMatch = swSource.match(/const\s+PRECACHE_URLS\s*=\s*\[([\s\S]*?)\];/);
if (!arrayMatch) {
  fail('Could not find PRECACHE_URLS array in dist/sw.js.');
}

const precacheUrls = [];
const strRegex = /['"]([^'"]+)['"]/g;
let m;
while ((m = strRegex.exec(arrayMatch[1])) !== null) {
  precacheUrls.push(m[1]);
}

if (precacheUrls.length === 0) {
  fail('PRECACHE_URLS in dist/sw.js is empty.');
}

const FORBIDDEN_PATTERNS = [
  /(^|\/)tests?(\/|$)/i,
  /\.test\.js$/i,
  /(^|\/)scripts(\/|$)/i,
  /(^|\/)\.github(\/|$)/i,
  /(^|\/)package(-lock)?\.json$/i
];

// 1. Verify every path in sw.js exists in dist/, uses clean URLs, and is not a test/dev file
for (const entry of precacheUrls) {
  if (/index\.html$/i.test(entry)) {
    fail(`Precached path "${entry}" must use a clean URL without index.html.`);
  }
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(entry)) {
      fail(`Forbidden test/dev path listed in sw.js: ${entry}`);
    }
  }

  let rel = entry.replace(/^\.\//, '').replace(/^\//, '');
  if (rel === '' || rel.endsWith('/')) {
    rel = `${rel}index.html`;
  }

  const target = path.join(DIST, rel);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    fail(`Precached path "${entry}" does not resolve to a file in dist/ (expected ${path.relative(ROOT, target)}).`);
  }
}

// 2. Verify dist/ itself contains no test or dev files
function walk(dir, relBase) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(relPath)) {
        fail(`Forbidden test/dev file found in dist/: ${relPath}`);
      }
    }
    if (entry.isDirectory()) {
      walk(path.join(dir, entry.name), relPath);
    }
  }
}

walk(DIST, '');

console.log(`OK: Verified ${precacheUrls.length} precached paths in dist/sw.js and confirmed no test/dev files in dist/.`);
