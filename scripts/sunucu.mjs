// Bilgisayarda deneme sunucusu: npm start. Yalnızca bu bilgisayardan erişilir.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = normalize(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.PORT) || 5173;
const turler = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png',
};

createServer(async (istek, yanit) => {
  try {
    const yol = decodeURIComponent(new URL(istek.url, 'http://localhost').pathname);
    const dosya = normalize(join(kok, yol.endsWith('/') ? `${yol}index.html` : yol));
    const tur = turler[extname(dosya)];
    if (!dosya.startsWith(kok.endsWith(sep) ? kok : kok + sep) || !tur) throw new Error('yok');
    const icerik = await readFile(dosya);
    yanit.writeHead(200, { 'Content-Type': tur, 'Cache-Control': 'no-cache' }).end(icerik);
  } catch {
    yanit.writeHead(404).end('Bulunamadı');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
