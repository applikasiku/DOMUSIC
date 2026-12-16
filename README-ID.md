# DO Music PRO — YouTube Music Edition

DO Music PRO adalah aplikasi web/PWA untuk menemukan musik dan video musik dari YouTube, dengan antarmuka bergaya layanan YouTube Music.

## Fitur
- Beranda rekomendasi, video musik trending, genre, dan kanal artis/label.
- Pencarian video musik melalui YouTube.
- Pemutaran menggunakan YouTube IFrame Player API resmi.
- Antrean, favorit, riwayat/playlist lokal, mini player, dan tampilan Now Playing.
- PWA untuk instalasi di perangkat.

## Sumber katalog dan pemutaran
- Katalog dan metadata: YouTube Data API v3 (atau provider metadata yang dikonfigurasi di Worker).
- Pemutaran: YouTube IFrame Player API resmi, dengan video/player yang terlihat.
- Aplikasi ini tidak mengunduh, mengekstrak, atau mengubah video YouTube menjadi file audio.
- Tidak ada pemutar audio MP3/R2 dalam mode YouTube saja.
- Ketersediaan embed, iklan, kontrol, dan pembatasan pemutaran mengikuti aturan YouTube.

## Konfigurasi Worker
Pastikan secret berikut dikonfigurasi pada Cloudflare Worker:
```bash
npx wrangler secret put YOUTUBE_API_KEY
```
Jika Worker memakai provider pencarian Apify, konfigurasi token melalui:
```bash
npx wrangler secret put APIFY_TOKEN
```
Jangan menaruh API key atau token di file HTML maupun kode frontend.

## Deploy
Dari direktori proyek:
```bash
npm install
npx wrangler login
npx wrangler deploy
```

## Pengujian
- `/api/health` — memeriksa konfigurasi Worker.
- Buka **Telusuri**, masukkan judul lagu atau nama artis, lalu pilih hasil.
- Pastikan YouTube Player terlihat dan dapat memutar video.
- Jika video tidak dapat di-embed, pilih video lain karena sebagian pemilik membatasi pemutaran di situs luar.

## Catatan
- YouTube playback tidak dijanjikan berjalan di latar belakang; perilakunya mengikuti YouTube dan browser.
- Jangan mencoba menyembunyikan player atau mengakali iklan/pembatasan YouTube.
- API key harus dibatasi di Google Cloud Console dan disimpan sebagai Worker secret.
