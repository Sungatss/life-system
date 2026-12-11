import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return sourceFiles(path);
  return /\.(js|jsx)$/.test(name) && !name.endsWith('.test.js') ? [path] : [];
});

test('every api.* call in the app has a client function', () => {
  const src = fileURLToPath(new URL('..', import.meta.url));
  // Read the names from the source: importing client.js needs Vite's import.meta.env.
  const client = readFileSync(new URL('./client.js', import.meta.url), 'utf8');
  const body = client.slice(client.indexOf('export const api = {'));
  const defined = new Set([...body.matchAll(/^ {2}([a-zA-Z]+):/gm)].map(([, name]) => name));
  const missing = new Set();
  for (const file of sourceFiles(src)) {
    for (const [, name] of readFileSync(file, 'utf8').matchAll(/\bapi\.([a-zA-Z]+)\b/g)) {
      if (!defined.has(name)) missing.add(`${name} (${file.slice(src.length)})`);
    }
  }
  assert.deepEqual([...missing], []);
});
