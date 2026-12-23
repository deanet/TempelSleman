<p align="center">
  <img src="public/assets/aistudio/image_9c4e6f26.png" alt="Ikon TempelSleman" width="96" height="96" />
</p>

<h1 align="center">TempelSleman</h1>

<p align="center">
  Manajer clipboard Menu Bar native (Swift + AppKit + SQLite3) yang ringan, cepat, dan 100% lokal untuk macOS 14+.
</p>

---

## Fitur Utama

- **Menu Bar Native & Ringan** — Dibangun langsung dengan Swift, AppKit, SwiftUI, dan SQLite3 tanpa Electron. Berjalan senyap di Menu Bar dengan dukungan Universal Binary (Apple Silicon M1–M4 & Intel Mac).
- **Mode Gelap, Terang & Sistem** — Tampilan dapat diubah seketika antara Gelap, Terang, atau mengikuti tema macOS.
- **Pratinjau Gambar Samping via Klik** — Klik baris gambar untuk membuka panel pratinjau di sisi samping (aman saat scroll, mendukung zoom hingga 300%, simpan PNG, dan salin cepat).
- **Impor dari Maccy** — Impor langsung riwayat dan sematan (pinned items) dari database Maccy (`Storage.sqlite`) tanpa perlu mulai ulang dari nol.
- **Tab Rapi & Bebas Gangguan** — Pisahkan teks, tautan, gambar, dan sematan. Item yang disematkan tidak memenuhi tab Teks agar salinan terbaru selalu mudah dijangkau.
- **100% Lokal & Privat** — Seluruh riwayat tersimpan di `~/Library/Application Support/TempelSleman` tanpa pelacakan, tanpa cloud, dan tanpa akun.

## Pintasan Keyboard

| Pintasan | Fungsi |
| :--- | :--- |
| `⌥V` atau `⇧⌘C` | Buka / tutup jendela TempelSleman dari aplikasi mana saja |
| `⌘1` – `⌘9` | Salin cepat item urutan 1 hingga 9 |
| `↑` / `↓` & `Enter` | Navigasi daftar dan tempel item terpilih |
| `⌘P` | Sematkan (pin) atau lepas sematan item |
| `⌘⌫` | Hapus item terpilih dari riwayat |
| `Esc` | Tutup pratinjau gambar atau jendela popover |

## Cara Pasang di macOS

1. Unduh **`TempelSleman.dmg`** terbaru dari halaman [GitHub Releases](https://github.com/dgprasetya/tempelsleman/releases/latest).
2. Buka file `.dmg`, lalu seret **`TempelSleman.app`** ke folder **Applications**.
3. Karena aplikasi ditandatangani secara lokal (*ad-hoc signed*), jika macOS menampilkan peringatan pengembang tidak dikenal saat pertama kali dibuka, jalankan perintah berikut di Terminal:

```bash
xattr -cr /Applications/TempelSleman.app
```

4. Buka kembali **TempelSleman** dari folder Applications.

## Build `.dmg` Secara Lokal di Mac

Pastikan Xcode Command Line Tools sudah terpasang (`xcode-select --install`), lalu jalankan:

```bash
chmod +x macos/build-dmg.sh
bash macos/build-dmg.sh
```

File hasil kompilasi akan tersedia di:
- `dist-mac/TempelSleman.dmg` (Universal Binary `arm64` + `x86_64`)
- `dist-mac/TempelSleman.dmg.sha256`

## Build Otomatis via GitHub Actions

Repositori ini menyertakan workflow [`.github/workflows/build-mac-dmg.yml`](.github/workflows/build-mac-dmg.yml) menggunakan runner **`macos-15-intel`** yang otomatis mengompilasi Universal Binary `TempelSleman.dmg` (Apple Silicon & Intel):

- Berjalan otomatis saat ada perubahan pada `macos/**`, ikon aplikasi, atau file workflow di branch `main`/`master`.
- Bisa dijalankan manual melalui tab **Actions → Build TempelSleman macOS (.dmg) → Run workflow** untuk merilis tag versi baru ke **GitHub Releases**.

## Menjalankan Website Publisher & Demo Web

```bash
npm install
npm run dev
```

Untuk build produksi web:

```bash
npm run build
```

## Dukung Pengembangan (Buy Me a Coffee)

TempelSleman gratis dan terbuka untuk semua pengguna Mac. Jika aplikasi ini membantu alur kerja harian Anda, Anda bisa mentraktir kopi lewat:

- **PayPal**: [paypal.me/dgprasetya](https://paypal.me/dgprasetya) (`@dgprasetya`)
- **QRIS**: Pindai QRIS **DG STORE KANDANG IT, PULS** (NMID: `ID1026648564601`) di bawah ini:

<p align="left">
  <img src="public/assets/aistudio/Kode_a7e40cd8.png" alt="QRIS DG STORE KANDANG IT, PULS" width="260" />
</p>

---

Dibuat oleh [dgprasetya.com](https://dgprasetya.com) di dekat Salam, Tempel, Sleman, Yogyakarta.
