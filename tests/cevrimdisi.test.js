import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const kok = new URL('../', import.meta.url);

test('çevrimdışı kopya bütün uygulama dosyalarını içerir', () => {
  const sw = readFileSync(new URL('sw.js', kok), 'utf8');
  const liste = [...sw.match(/DOSYALAR = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const d of liste) assert.ok(existsSync(new URL(d, kok)), `${d} yok`);
  for (const klasor of ['js', 'css', 'icons']) {
    for (const d of readdirSync(new URL(`${klasor}/`, kok))) assert.ok(liste.includes(`${klasor}/${d}`), `${klasor}/${d} listede yok`);
  }
});
