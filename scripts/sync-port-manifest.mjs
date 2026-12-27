import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  'src/core/gradientEngine.js',
  'gradient-studio.html'
];

console.log('# Universal Gradient Code Studio — Downstream Port Provenance Manifest\n');
for (const rel of files) {
  const content = readFileSync(resolve(root, rel));
  const sha256 = createHash('sha256').update(content).digest('hex');
  console.log(`- \`${rel}\`: SHA-256 \`${sha256}\` (${content.length} bytes)`);
}
