// Uygulama dosyalarının özetini sw.js'e yazar: npm run surum
// Özet değişince telefonlar yeni sürümü bir bütün olarak indirir. Unutulursa testler hata verir.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const kok = new URL('../', import.meta.url);
const SATIR = /const KOPYA = 'butce-takip-[^']*';/;
const metin = (yol) => readFileSync(new URL(yol, kok), 'utf8').replaceAll('\r\n', '\n');

export const dosyaListesi = () => [...metin('sw.js').match(/DOSYALAR = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

export function ozet() {
  const h = createHash('sha256').update(metin('sw.js').replace(SATIR, ''));
  for (const d of dosyaListesi()) {
    const yol = d === './' ? 'index.html' : d;
    h.update(`\n${yol}\n`).update(yol.endsWith('.png') ? readFileSync(new URL(yol, kok)) : metin(yol));
  }
  return h.digest('hex').slice(0, 12);
}
export const yaziliOzet = () => metin('sw.js').match(SATIR)[0].match(/butce-takip-([^']*)/)[1];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const yeni = ozet();
  writeFileSync(new URL('sw.js', kok), metin('sw.js').replace(SATIR, `const KOPYA = 'butce-takip-${yeni}';`));
  console.log(`Sürüm özeti: ${yeni}`);
}
