// Đóng gói trình mô phỏng thành một tệp HTML duy nhất: prototype/index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const result = await build({ entryPoints: [join(root, 'simulator/src/main.js')], bundle: true, format: 'iife',
  target: 'es2019', minify: false, write: false, charset: 'utf8' });
const js = result.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const html = readFileSync(join(root, 'simulator/index.template.html'), 'utf8').replace('/*__BUNDLE__*/', () => js);
mkdirSync(join(root, 'prototype'), { recursive: true });
writeFileSync(join(root, 'prototype/index.html'), html);
console.log('prototype/index.html', Math.round(html.length / 1024) + ' kB');
