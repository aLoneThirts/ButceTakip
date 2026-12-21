import test from 'node:test';
import assert from 'node:assert/strict';
import { anahtarGecerli, hataMetni, sadeMetin, sor } from '../js/yapayzeka.js';

const ANAHTAR = 'gsk_deneme0000000000000000';
const olay = (delta, finish_reason = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}\n\n`;
/** Metni baytlara böler; Türkçe harfler ve satırlar parçalar arasında bölünür. */
const akis = (metin, boy = 7) => {
  const b = new TextEncoder().encode(metin);
  return new Response(new ReadableStream({
    start(c) { for (let i = 0; i < b.length; i += boy) c.enqueue(b.slice(i, i + boy)); c.close(); },
  }));
};
const dene = async (yanit, ek = {}) => {
  const asil = globalThis.fetch;
  const istekler = [];
  globalThis.fetch = async (adres, secenek) => { istekler.push({ adres, ...secenek }); return typeof yanit === 'function' ? yanit() : yanit; };
  const gelen = [];
  try {
    const sonuc = await sor({ anahtar: ANAHTAR, mesajlar: [{ role: 'user', content: 'Soru' }], yaz: (m) => gelen.push(m), ...ek });
    return { sonuc, gelen, istek: istekler[0] };
  } finally {
    globalThis.fetch = asil;
  }
};
const hatasi = (yanit) => dene(yanit).then(() => assert.fail('hata bekleniyordu'), hataMetni);

test('cevap parça parça gelir ve doğru birleşir', async () => {
  const { sonuc, gelen, istek } = await dene(akis(`${olay({ role: 'assistant' })}${olay({ content: 'Önce kartını ' })}: yorum\n\n${olay({ content: 'öde, ₺4.000.' })}${olay({}, 'stop')}data: [DONE]\n\n`));
  assert.deepEqual(sonuc, { metin: 'Önce kartını öde, ₺4.000.', yarim: false });
  assert.deepEqual(gelen, ['Önce kartını ', 'Önce kartını öde, ₺4.000.']);
  assert.equal(istek.adres, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(istek.headers.authorization, `Bearer ${ANAHTAR}`);
  const govde = JSON.parse(istek.body);
  assert.deepEqual(govde.messages.map((m) => m.role), ['system', 'user']);
  assert.ok(!istek.body.includes(ANAHTAR));
});

test('uzun cevap yarım olarak işaretlenir, kopan bağlantı tam cevap sayılmaz', async () => {
  assert.equal((await dene(akis(olay({ content: 'a' }) + olay({}, 'length')))).sonuc.yarim, true);
  assert.match(await hatasi(akis(olay({ content: 'a' }))), /ulaşılamadı/);
});

test('hatalar anlaşılır cümleye çevrilir', async () => {
  const hata = (status, message = 'x') => new Response(JSON.stringify({ error: { message } }), { status });
  assert.match(await hatasi(hata(401)), /Anahtar kabul edilmedi/);
  assert.match(await hatasi(hata(429, 'Rate limit reached on tokens per minute (TPM)')), /Bir dakika bekle/);
  assert.match(await hatasi(hata(429, 'Rate limit reached on requests per day (RPD)')), /Yarın/);
  assert.match(await hatasi(hata(413)), /fazla uzun/);
  assert.match(await hatasi(hata(503)), /yoğun/);
  assert.match(await hatasi(new Response('<html>', { status: 502 })), /yoğun/);
  assert.match(await hatasi(akis('data: {"error":{"message":"x","status_code":429}}\n\n')), /Bir dakika bekle/);
  assert.match(await hatasi(() => { throw new TypeError('Failed to fetch'); }), /İnternet/);
});

test('anahtar biçimi ve düz metne çevirme', () => {
  assert.ok(anahtarGecerli(ANAHTAR));
  for (const a of ['', 'gsk_', 'gsk_abc def ghi jkl mno pqr stu', 'sk-ant-api03-abcdefghijklmnopqrstuv']) assert.equal(anahtarGecerli(a), false, a);
  assert.equal(sadeMetin('## Plan\n* **Kart**: 5 * 2\n- Kredi'), 'Plan\n- Kart: 5 * 2\n- Kredi');
});
