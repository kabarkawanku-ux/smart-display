# Smart Display Meja

Aplikasi layar penuh untuk tablet Android di meja kerja. Sekali lirik, langsung kelihatan jam, jadwal sholat, cuaca, agenda hari ini, daftar tugas, dan satu ayat atau quote harian. Warna latarnya mengikuti langit, berganti dari Subuh sampai Isya berdasarkan jadwal sholat.

![Tampilan Smart Display](screenshot.png)

*Screenshot memakai data contoh.*

## Fitur

- **Jam besar** dengan detik, tanggal Masehi, dan tanggal Hijriah.
- **Lintasan matahari:** busur dari Terbit sampai Maghrib dengan titik matahari yang bergerak, lengkap dengan enam waktu sholat dan hitung mundur ke sholat berikutnya.
- **Warna langit per fase hari:** Subuh, pagi, siang, sore, Maghrib, dan malam. Layar otomatis meredup antara Isya dan Subuh.
- **Lokasi otomatis:** cuaca, jadwal sholat, dan nama tempat mengikuti GPS tablet. Jam ikut zona waktu tablet (WIB, WITA, WIT). Koordinat dibulatkan ke sekitar 1 km di tablet sebelum dikirim.
- **Cuaca saat ini:** suhu, kondisi, peluang hujan, serta suhu minimum dan maksimum hari ini. Warna langit ikut kelabu saat mendung dan muncul garis hujan saat hujan.
- **Agenda hari ini** dari database Calendar di Notion. Agenda yang sedang berlangsung diberi sorotan.
- **Daftar tugas** dari database Tasks di Notion. Tap dua kali untuk menandai selesai, dan statusnya langsung berubah di Notion.
- **Adzan** saat masuk waktu sholat, dengan tombol Hentikan dan Bisukan, lalu hitung mundur iqamah. Bisa diatur per waktu sholat, dan file suaranya dipilih sendiri dari tablet.
- **Pop up pengingat** sebelum dan saat agenda dimulai, 10 menit sebelum sholat, serta ringkasan tugas pukul 09.00 dan 15.00.
- **Mode fokus (pomodoro):** tap jam. Pilih tugas, lalu mulai 25/5, 50/10, atau waktu sendiri dalam menit dan detik. Timer dijeda otomatis saat adzan.
- **Mode kalender:** tap tanggal. Agenda dan tugas sebulan dari Notion, jam, dan tombol untuk menambah agenda atau tugas.
- **Tanggal merah dan cuti bersama** 2027 dari SKB 3 Menteri, ditandai di kalender dan layar utama.
- **Puasa:** pengingat malam sebelumnya, alarm sahur, hitung mundur imsak dan buka. Tanggal Hijriah mengikuti kalender Kemenag dan bisa digeser satu hari.
- **Persiapan besok:** pop up malam berisi jadwal besok dan tugas tersisa, yang bisa digeser ke besok dengan satu tap.
- **Teks harian:** selang-seling ayat Al-Qur'an dan quote dari Notion.
- **Bisa di-install** sebagai aplikasi layar penuh, layar tetap menyala, dan tetap terbuka saat offline dengan menampilkan data terakhir.

## Cara kerja

```
Tablet (PWA dari GitHub Pages)
        │  POST + APP_KEY
        ▼
Google Apps Script (API)
        ├── Open-Meteo ............ cuaca
        ├── Aladhan ............... jadwal sholat (metode Kemenag RI)
        ├── api.quran.gading.dev .. ayat & terjemahan
        └── Notion API ............ agenda, tugas, quote

Google Calendar ──(sinkron tiap jam)──► Notion Calendar
```

Repo ini hanya berisi **tampilan** aplikasi. Kode server (Google Apps Script) disimpan terpisah di akun Google pemilik, dan **token maupun kunci tidak pernah disimpan di repo ini**.

## Isi repo

| File | Fungsi |
| --- | --- |
| `index.html` | Seluruh tampilan dan logika aplikasi |
| `manifest.webmanifest` | Pengaturan supaya bisa di-install sebagai aplikasi layar penuh |
| `sw.js` | Service worker: menyimpan aplikasi supaya tetap terbuka saat offline |
| `bricolage.woff2` | Font Bricolage Grotesque (jam dan judul) |
| `jakarta.woff2` | Font Plus Jakarta Sans (teks) |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Ikon aplikasi |
| `screenshot.png` | Gambar untuk README ini |

## Pemasangan

### 1. Server (Google Apps Script)

1. Buat project baru di [script.google.com](https://script.google.com). Isi dengan `Code.gs`, dan tambahkan `GCalSync.gs` kalau ingin sinkron Google Calendar.
2. Buka **Project Settings**:
   - Set **Time zone** ke `(GMT+07:00) Jakarta`.
   - Di **Script Properties**, tambahkan `NOTION_TOKEN` berisi API token connection Notion.
3. Sesuaikan `CONFIG` di bagian atas `Code.gs`: lokasi default (dipakai kalau izin lokasi tidak diberikan), ID database Notion, dan nama kolom.
4. Jalankan **`generateAppKey`** sekali, lalu salin kunci yang muncul di Execution log.
5. Jalankan **`testSetup`** dan pastikan semua bagian bernilai `"ok": true`.
6. Pilih **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**. Data tetap terlindungi oleh `APP_KEY`.
   - Salin **Web app URL**, yang berakhiran `/exec`.
7. Opsional: jalankan **`installCalendarSync`** untuk menyalin event Google Calendar ke Notion setiap jam.

### 2. Notion

1. Buat connection di [Developer portal Notion](https://app.notion.com/developers/connections), lalu nyalakan **Read content**, **Update content**, dan **Insert content**.
2. Di halaman induk yang berisi database Calendar, Tasks, dan Quotes, klik **••• → Connections → + Add connection** dan pilih connection tadi.

### 3. GitHub Pages

1. Upload semua file repo ini ke branch `main`, langsung di root (bukan di dalam subfolder).
2. Buka **Settings → Pages**, set **Source: Deploy from a branch**, Branch `main`, folder `/ (root)`.
3. Tunggu 1–2 menit sampai alamat `https://<username>.github.io/<nama-repo>/` aktif.

### 4. Tablet Android

1. Buka alamat GitHub Pages di **Chrome**, lalu pilih **⋮ → Install app**.
2. Buka aplikasinya dari home screen, lalu isi **Web app URL** dan **APP_KEY**. Saat diminta, izinkan akses **lokasi**.
3. Supaya layar tidak mati saat dicas, aktifkan **Developer options → Stay awake**.

## Pemakaian

| Aksi | Cara |
| --- | --- |
| Tandai tugas selesai | Tap tugas sekali, lalu tap lagi dalam 3 detik |
| Mode fokus | Tap jam |
| Kalender | Tap hari dan tanggal |
| Persiapan besok | Tap judul "Hari ini" |
| Batalkan puasa hari ini | Tap hitungan mundur puasa di bawah tanggal |
| Pengaturan | Tap ikon di kanan hitungan mundur sholat, atau tahan jam 1,5 detik |
| Pilih suara adzan | Pengaturan, lalu Pilih file. Tanpa file, yang berbunyi lonceng |
| Matikan semua suara adzan | Tap ikon speaker |
| Ganti URL atau kunci | Pengaturan, lalu Ubah koneksi |
| Tambah quote | Isi database Quotes di Notion, lalu centang **Aktif** |
| Tambah atau ubah daftar ayat | Edit `AYAT_LIST` di `Code.gs` |

Data diperbarui otomatis setiap 5 menit, setiap kali aplikasi dibuka, dan saat internet tersambung kembali.

## Memperbarui

- **Tampilan:** upload ulang file yang berubah ke repo ini. Tablet memakai versi baru saat aplikasi dibuka berikutnya.
- **Server:** setelah mengubah `Code.gs`, pilih **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. URL tetap sama.
- **Daftar libur tahun baru:** tambahkan ke `HOLIDAYS` di `index.html` setelah SKB terbit, begitu juga awal bulan Hijriah di `HSTART`. Naikkan nomor versi di `index.html` dan `sw.js`.
- **Kunci bocor:** jalankan `generateAppKey` lagi. Kunci lama langsung tidak berlaku, lalu masukkan kunci baru di tablet.

## Kalau ada masalah

| Gejala | Penyebab yang umum |
| --- | --- |
| Halaman 404 di GitHub Pages | File ter-upload di dalam subfolder, atau Pages belum selesai deploy (cek tab **Actions**) |
| "APP_KEY ditolak" | Kunci salah ketik, atau `generateAppKey` dijalankan ulang |
| Lokasi tetap di lokasi default | Izin lokasi ditolak. Buka Settings Android, lalu Apps, Smart Display (atau Chrome), Permissions, Location, pilih Allow |
| Adzan tidak berbunyi | Aplikasi harus terbuka di layar. Cek ikon speaker, volume media tablet, lalu tombol Coba di Pengaturan |
| Kalender menulis "Code.gs belum versi baru" | `Code.gs` belum di-deploy sebagai New version |
| Gagal menambah agenda atau tugas | **Insert content** belum dinyalakan di connection Notion |
| "Gagal terhubung" | Akses deploy belum diset ke **Anyone**, atau URL bukan yang berakhiran `/exec` |
| Agenda atau tugas error 404 | Connection Notion belum diberi akses ke halaman induk database |
| Tampilan tidak berubah setelah update | Buka Pengaturan, lalu tap **Cek versi baru**. Pastikan `index.html` dan `sw.js` di-upload bersamaan |

## Sumber data dan kredit

- Cuaca: [Open-Meteo](https://open-meteo.com)
- Jadwal sholat: [Aladhan API](https://aladhan.com/prayer-times-api), metode Kementerian Agama RI
- Hari libur: SKB 3 Menteri. Awal bulan Hijriah: Kalender Hijriah Indonesia, Kemenag RI
- Ayat dan terjemahan: [api.quran.gading.dev](https://github.com/gadingnst/quran-api), terjemahan bersumber dari quran.kemenag.go.id
- Agenda, tugas, dan quote: [Notion API](https://developers.notion.com)
- Nama tempat dari koordinat: layanan Maps bawaan Google Apps Script
- Font: [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) dan [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans), lisensi SIL Open Font License
