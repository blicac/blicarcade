'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const RUNTIME_FILES = [
  'index.html',
  'style.css',
  'app.js',
  'manifest.json',
  'sw.js',
  '_headers'
];

const RUNTIME_DIRS = ['games'];

function copyDirFiltered(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (entry.name === 'tests' || entry.name.endsWith('.test.js')) continue;

    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirFiltered(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const file of RUNTIME_FILES) {
  const src = path.join(ROOT, file);
  if (!fs.existsSync(src)) {
    console.error(`Missing runtime file: ${file}`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(DIST, file));
}

for (const dir of RUNTIME_DIRS) {
  const src = path.join(ROOT, dir);
  if (!fs.existsSync(src)) {
    console.error(`Missing runtime directory: ${dir}`);
    process.exit(1);
  }
  copyDirFiltered(src, path.join(DIST, dir));
}

console.log('Built dist/ with runtime files only.');
