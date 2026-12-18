# PulsarStudio

<p align="center">
  <a href="https://nellpie.github.io/PulsarStudio/"><img src="https://img.shields.io/badge/%E2%96%B6%20Open%20in%20browser-Tar%C4%B1y%C4%B1c%C4%B1da%20a%C3%A7-7c6cff?style=for-the-badge" alt="Open in browser / Tarayıcıda aç" height="38"></a>
</p>

<p align="center"><a href="https://nellpie.github.io/PulsarStudio/">nellpie.github.io/PulsarStudio</a></p>

**Browser-based map animation studio for history and war maps.**
**Tarih ve savaş haritaları için tarayıcıda çalışan harita animasyon stüdyosu.**

Paint countries, draw arrows and front lines, place commanders, armies and warships, add captions and dates, move the camera in 3D, and export the result as an MP4 video. Everything runs in your browser: no install, no account, no internet needed.

🇹🇷 Türkçe açıklama aşağıda.

---

## ✨ Features

- **Map layers:** country fills, free-drawn areas, animated arrows, front lines, city and region labels, flashes and markers
- **Historical basemaps:** present-day borders, **1914** and **1910** world maps, with an editable border tool
- **Characters & units:** commander portraits with flag badges, army tokens, 3D warships that turn and leave a wake
- **Gunfire:** WW2-style machine-gun bursts and rifle volleys, muzzle flashes and tracers in sync with the sound; pick the firing army straight on the map
- **Effects:** snow, blizzard, rain, explosions, fire, gunfire with synced sound, physical relief map, drifting clouds
- **Sharp terrain close up:** when you zoom in, mountains are sharpened with real elevation data (needs internet; without it the map looks as before)
- **Timeline like a video editor:** layers, drag & trim clips, fades, keyframes for position, scale, opacity and shapes (e.g. an advancing front)
- **Camera:** keyframed pan, zoom, 3D tilt and rotation with smooth / linear / fly transitions
- **Export:** MP4 (H.264) up to 4K at 25–60 fps, or a single frame as PNG
- **Bilingual UI:** English and Turkish, switch with the 🌐 button in the top bar

## 🚀 Getting started

**Online:** click **▶ Open in browser** at the top, or go to [nellpie.github.io/PulsarStudio](https://nellpie.github.io/PulsarStudio/).

**Offline:**

1. Download this repository (**Code → Download ZIP**) and unzip it.
2. Double-click **`index.html`**. It opens in your browser.
3. Pick **New / example… → Example: Caucasus Front** to see a finished project, or start a blank one.

Chrome or Edge is recommended, since they can encode video with sound.

## ⌨️ Shortcuts

| Key | Action |
|---|---|
| Space | Play / pause |
| S | Split selected clip at playhead |
| Delete | Delete selected |
| Ctrl + C / Ctrl + V | Copy / paste |
| Ctrl + D | Duplicate |
| Ctrl + Z / Ctrl + Shift + Z | Undo / redo |
| K | Camera keyframe |
| J | Shape / motion keyframe |
| ← → / Shift + ← → | One frame / one second |
| Home / End | Go to start / end |

## 📁 Project structure

```
PulsarStudio/
├── index.html          page layout, top bar, icons
├── css/
│   ├── style.css       colours and design (palette in :root at the top)
│   └── fonts.css       embedded fonts
├── js/
│   ├── app.js          the editor
│   ├── i18n.js         language system (EN / TR)
│   ├── i18n-en.js      English translations
│   └── lib/            d3, topojson-client, mp4-muxer
└── data/
    ├── map-data.js     borders, historical maps, example project
    ├── hires.js        high-resolution coastlines and borders
    ├── relief-*.js     terrain relief images
    ├── clouds.js       cloud images
    └── fx-*.js         effect images and sounds
```

Images and sounds are embedded in the `data/*.js` files on purpose. This way the app works when opened straight from disk, including video export.

## 🙏 Credits

- Close-up terrain detail: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (Mapzen / Tilezen: SRTM, GMTED, ETOPO1 and other public elevation data)
- Effect images and sounds: [OpenGameArt.org](https://opengameart.org) (CC0)
- Machine-gun sound: real recorded full-auto 7.62 mm bursts (near and mid distance) from [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) (CC0)
- Snow footage: [Videezy.com](https://www.videezy.com). If you use the snow effect, add *"Snow footage: Videezy.com"* to your video description.
- Libraries: [d3](https://d3js.org), [topojson-client](https://github.com/topojson/topojson-client), [mp4-muxer](https://github.com/Vanilagy/mp4-muxer)

---

## 🇹🇷 Türkçe

PulsarStudio, tarih ve savaş haritası videoları hazırlamak için tarayıcıda çalışan bir editör. Ülkeleri boyar, ok ve cephe hatları çizer, komutan, ordu ve savaş gemisi eklersin. Altyazı ve tarihleri yerleştirip kamerayı 3D hareket ettirirsin, sonucu MP4 olarak dışa aktarırsın. Kurulum, hesap ya da internet gerekmez.

**Nasıl açılır:** En üstteki **▶ Tarayıcıda aç** butonuna tıkla ya da [nellpie.github.io/PulsarStudio](https://nellpie.github.io/PulsarStudio/) adresine git. İnternetsiz kullanmak için repoyu indir (**Code → Download ZIP**), zip'ten çıkar, `index.html` dosyasına çift tıkla.

**Yakın plan arazi:** Yakınlaşınca dağlar gerçek yükseklik verisiyle keskinleşir (internet gerekir). Proje › Fiziki harita › “Ayrıntılı arazi” ile kapatılabilir.

**Dil:** Varsayılan dil İngilizce. Üst çubuktaki 🌐 **EN / TR** tuşuyla Türkçeye geçilir, seçim hatırlanır.

**Yeni metin eklerken:** Arayüz metinleri kodda Türkçe yazılı. İngilizce modda `js/i18n-en.js` sözlüğüyle çevrilir. Yeni bir Türkçe metin eklersen İngilizcesini de bu dosyaya `"Türkçe metin": "English text"` şeklinde ekle.

**Önemli:** `index.html`'in en altındaki `<script>` satırlarının sırasını değiştirme. Önce `i18n-en.js` ve `i18n.js`, en sonda `app.js` yüklenmeli.
