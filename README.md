# Bütçe Takip

Maaş gününe kadar **bugün ne kadar harcayabileceğini** gösteren, iPhone'da ana ekrana eklenen bütçe defteri.

- Kayıtlar yalnızca telefonda (tarayıcının deposunda) durur, hiçbir yere gönderilmez.
- İlk açılıştan sonra internetsiz çalışır.
- Kurulacak paket veya derleme adımı yoktur: düz HTML, CSS ve JavaScript.

## Hesap nasıl yapılıyor?

- Dönem, maaş gününden bir sonraki maaş gününün öncesine kadar sürer. Ay kısaysa maaş günü ayın son günü sayılır.
- Harcanabilir para = gelir − sabit giderler + ek gelir − harcamalar.
- Günlük sınır = gün başındaki harcanabilir para ÷ bugün dahil kalan gün.
- Dönem ortasında başlanırsa gelir yerine kullanıcının girdiği "elimdeki para" kullanılır.
- Önceki dönemden artan para yeni döneme eklenmez.

## Bilgisayarda çalıştırma

```
npm start   # http://localhost:5173
npm test
```

## Dosyalar

| Dosya | Görevi |
|---|---|
| `js/hesap.js` | Tutar, tarih ve bütçe hesapları |
| `js/depo.js` | Saklama, denetleme ve yedek |
| `js/app.js` | Ekranlar |
| `sw.js` | İnternetsiz çalışma; yeni bir dosya eklenince listesine de yazılmalı |
| `scripts/simge.py` | Simgeleri yeniden üretir |
