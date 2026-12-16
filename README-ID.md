# DO Music PRO — Cloudflare Hybrid Edition

Paket ini mempertahankan UI DO Music PRO dan menambahkan dua sumber katalog:
- YouTube melalui YouTube IFrame Player API (embed video yang terlihat).
- Audio MP3/AAC milik sendiri/berlisensi dari Cloudflare R2 melalui HTMLAudioElement.

## Background playback
Pemutaran latar belakang dan kontrol lock-screen ditujukan untuk track audio R2. YouTube tetap memakai embed resmi dan tunduk pada kebijakan YouTube serta pembatasan browser; jangan mengandalkan YouTube untuk background playback. Tidak ada audio senyap palsu atau player YouTube tersembunyi untuk melewati pembatasan.

## 1. Siapkan R2
Buat bucket Cloudflare R2 bernama `do-music-audio`. Unggah MP3/M4A/AAC yang Anda miliki haknya. Atur custom metadata untuk setiap object: `title`, `artist`, `album` (opsional), `genre`, `cover` (URL HTTPS), `duration` (mis. `03:45`), `description`. Pastikan Content-Type sesuai, misalnya `audio/mpeg`.

## 2. Pemutaran YouTube dan API key
DO Music PRO memakai YouTube Data API v3 untuk pencarian/metadata dan YouTube IFrame Player API untuk pemutaran video resmi. API scraper dari repositori Unofficial-YoutubeApi yang Anda unggah hanya mengambil metadata pencarian dari HTML YouTube; kode tersebut tidak menghasilkan URL stream audio. Karena itu, integrasi ini memakai pola pencarian resmi dan memutar hasil melalui iframe YouTube yang terlihat.

Aktifkan YouTube Data API v3 di Google Cloud Console, buat API key baru, batasi key hanya untuk YouTube Data API v3, lalu jalankan:
```bash
npx wrangler secret put YOUTUBE_API_KEY
```
Masukkan key saat diminta. HTML lama Anda memuat key API langsung di browser. **Rotasi/revoke key lama tersebut sekarang** di Google Cloud Console dan jangan pernah memasukkan key baru ke HTML.

## 3. Deploy
Install Node.js LTS, lalu dari folder proyek jalankan:
```bash
npm install -g wrangler
npx wrangler login
npx wrangler deploy
```
File `wrangler.toml` menghubungkan asset statis, Worker, dan bucket R2. Jika nama bucket Anda berbeda, ubah `bucket_name`.

## 4. Tes
- Buka menu **Telusuri**, cari judul atau nama artis, lalu pilih hasil untuk memutar video melalui YouTube Player.
- Jika video tidak bisa di-embed, coba hasil lain; beberapa pemilik membatasi pemutaran di situs luar.
- `/api/health` — status konfigurasi Worker
- `/api/tracks` — daftar audio dari R2
- `/media/nama-file.mp3` — streaming audio; URL dibuat otomatis oleh katalog

Setelah audio diunggah ke R2, refresh website dan track akan masuk ke katalog gabungan.

## 5. Ikon PWA
Ikon PWA `public/icons/icon-192.png` dan `public/icons/icon-512.png` sudah disertakan dalam paket. Ganti dengan logo final jika diperlukan.

## Catatan
- Media Session dan background playback bergantung pada browser/OS; uji PWA di Android Chrome.
- Cache service worker tidak menyimpan API atau file audio; katalog dan audio tetap diminta dari jaringan.
- Cloudflare free tier memiliki kuota penggunaan. Periksa batas terbaru akun Cloudflare Anda.
