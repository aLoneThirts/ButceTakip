import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { dosyaListesi, ozet, yaziliOzet } from '../scripts/surum.mjs';

const kok = new URL('../', import.meta.url);

test('çevrimdışı kopya bütün uygulama dosyalarını içerir', () => {
  const liste = dosyaListesi();
  for (const d of liste) assert.ok(existsSync(new URL(d, kok)), `${d} yok`);
  for (const klasor of ['js', 'css', 'icons']) {
    for (const d of readdirSync(new URL(`${klasor}/`, kok))) assert.ok(liste.includes(`${klasor}/${d}`), `${klasor}/${d} listede yok`);
  }
});

test('sürüm özeti güncel (değilse telefonlar yeniliği almaz: npm run surum)', () => {
  assert.equal(yaziliOzet(), ozet());
});
