# AVGEEK F1

Tarayıcıda oynanan 3 boyutlu yarış oyunu. Kurulum gerekmez, `index.html` açılır.

**Oyna:** https://avgeekata340.github.io/AVGEEK-F-1/ (GitHub Pages açıldıktan sonra)

## Kontroller

| Tuş | İş |
| --- | --- |
| ↑ ↓ ← → veya W A S D | Gaz, fren, direksiyon |
| Shift | Boost |
| E | DRS |
| X / Z | Vites yükselt / düşür (manuel viteste) |
| C, B, Y, R, Esc | Kamera seç, geriye sar, yağmur, piste dön, duraklat |
| + / − veya fare tekerleği | Spotter kamerasında zoom |

Tüm tuşlar oyun içindeki **TUŞLAR** sayfasından değişir. Oyun kolu ve dokunmatik ekran da çalışır.

## Dosyalar

- `car.js`: araç modeli (loft, kanat profili ve torna yüzeyleri)
- `world.js`: pist, arazi, tribünler, 23.000 ağaç
- `shaders.js`: PBR, hacimli bulut, gölge, GI, SSR, bloom
- `gfx.js`: WebGL2 çizim motoru ve araç desenleri
- `game.js`: fizik, rakipler, kamera, ses
- `crash.js`: kaza fiziği
- `ui.js`: garaj, ayarlar, dokunmatik tuşlar

## Bilgisayarda çalıştırma

```
python3 -m http.server 8000
```

Sonra tarayıcıda `http://localhost:8000` adresini aç.
