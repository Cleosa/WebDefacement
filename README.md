# SERP Crawler — Web Defacement Detection Engine

> Mesin deteksi otomatis **Web Defacement Ringan**, **Cloaking**, dan **SERP Spam Injection** pada situs institusi pemerintah (`.go.id`) dan akademik (`.ac.id`) Indonesia yang disusupi konten perjudian daring (*slot*, *gacor*, *togel*, dsb).

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A518-green.svg)](https://nodejs.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-brightgreen.svg)](https://www.mongodb.com/)
[![Puppeteer](https://img.shields.io/badge/Puppeteer-Fingerprint-orange.svg)](https://github.com/CheshireCaat/puppeteer-with-fingerprints)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](#lisensi)

---

## Daftar Isi

- [Latar Belakang](#latar-belakang)
- [Fitur Utama](#fitur-utama)
- [Arsitektur Pipeline](#arsitektur-pipeline)
- [Metodologi Deteksi](#metodologi-deteksi)
- [Struktur Proyek](#struktur-proyek)
- [Prasyarat](#prasyarat)
- [Instalasi](#instalasi)
- [Konfigurasi](#konfigurasi)
- [Cara Pakai](#cara-pakai)
- [Output](#output)
- [Skema Database](#skema-database)
- [Disclaimer](#disclaimer)
- [Lisensi](#lisensi)

---

## Latar Belakang

Domain resmi pemerintah (`.go.id`) dan institusi pendidikan (`.ac.id`) Indonesia kerap menjadi target injeksi SEO judi online. Penyerang memanfaatkan reputasi domain tersebut untuk mempromosikan laman perjudian melalui teknik **cloaking** (menampilkan konten berbeda untuk Googlebot vs pengunjung) dan **reflective redirect / defacement ringan**.

Proyek ini menyediakan *pipeline* end-to-end yang otomatis:
1. Menemukan URL mencurigakan via Google dorking.
2. Merender halaman dalam dua mode (pengunjung normal & Googlebot).
3. Menganalisis perbedaan DOM, kecocokan snippet, dan kata kunci judi.
4. Mengklasifikasi tingkat ancaman dan menyajikannya sebagai laporan HTML interaktif.

## Fitur Utama

- **Google Dorking Otomatis** — query `keyword site:.go.id OR site:.ac.id` pada 3 halaman SERP.
- **Dual-Mode Headless Crawling** — merender halaman yang sama dua kali: sebagai *user normal* dan sebagai *Googlebot* untuk membongkar cloaking.
- **Browser Fingerprint Spoofing** — memakai [`puppeteer-with-fingerprints`](https://github.com/CheshireCaat/puppeteer-with-fingerprints) (Bablosoft) untuk menghindari deteksi anti-bot.
- **Deteksi CAPTCHA Otomatis** — *pipeline* otomatis di-*pause* saat CAPTCHA muncul dan lanjut sendiri setelah pengguna menyelesaikannya secara manual.
- **NLP Cosine Similarity** — menggunakan library [`natural`](https://github.com/NaturalNode/natural) dengan Term Frequency untuk membandingkan teks SERP vs DOM normal vs DOM Googlebot.
- **Lexical URL Risk Scoring** — skor berbasis panjang URL, karakter khusus, kedalaman path, dan keyword judi.
- **Threat Classification** — 5 kategori hasil: `Normal`, `Cloaking`, `SERP Spam`, `RSP/Redirect`, `Web Defacement Ringan`.
- **Actionable Remediation** — saran mitigasi spesifik per kategori ancaman (restore backup, patch `.htaccess`, sanitasi CMS, dsb).
- **Batch Processing** — menerima banyak keyword dalam satu *run*, lengkap dengan *smart skip* untuk URL yang sudah dianalisis pada keyword sebelumnya.
- **Concurrency Control** — menggunakan `p-limit` untuk membatasi jumlah tab paralel (default: 2).
- **Context-Aware Defacement Detection** — membedakan konten edukasi/sosialisasi/penelitian *tentang* judol vs injeksi promosi judi sebenarnya, agar halaman akademik & sosialisasi anti-judi tidak *false-positive*.
- **HTML Dashboard Konsolidasi (Satu File)** — seluruh hasil dari semua keyword dirender ke **satu** `Dashboard.html` dengan filter interaktif (Keyword, Domain, Kategori Ancaman, Pencarian URL). Visualisasi memakai Chart.js (Doughnut + Bar). Otomatis dibuka di browser saat pipeline selesai.

## Arsitektur Pipeline

```
┌─────────────────────────────────────────────────────────────────────┐
│                     SERP CRAWLER PIPELINE                            │
└─────────────────────────────────────────────────────────────────────┘

   [User CLI]                                                           
       │                                                                
       │  $ npm run dev "slot" "togel" "gacor"                          
       ▼                                                                
┌──────────────────┐      ┌─────────────────────┐      ┌──────────────┐
│  SerpCrawler     │ ───▶ │   MongoDB           │      │  Browser Pool│
│  (Google Dork)   │      │   • SerpResult      │ ◀──▶ │  (Bablosoft  │
└──────────────────┘      │   • WebPage         │      │   Fingerprint)│
       │                   │   • Analysis        │      └──────────────┘
       ▼                   └─────────────────────┘              ▲       
┌──────────────────┐                 ▲                          │       
│  PageCrawler     │ ────────────────┤                          │       
│  (Dual-Mode UA)  │ ────────────────┼──────────────────────────┘       
│  Normal+Googlebot│                 │                                  
└──────────────────┘                 │                                  
       │                             │                                  
       ▼                             │                                  
┌──────────────────┐                 │                                  
│  SerpAnalyzer    │ ────────────────┤                                  
│  • Lexical Score │                 │                                  
│  • Mismatch NLP  │                 │                                  
│  • Cloaking Det. │                 │                                  
└──────────────────┘                 │                                  
       │                             │                                  
       ▼                             │                                  
┌──────────────────┐                 │                                  
│ ReportGenerator  │ ────────────────┘                                  
│ • ASCII Summary  │   (per keyword, ke terminal)                       
│ • Consolidated   │   (satu file HTML, di akhir pipeline)              
│   HTML Dashboard │                                                    
└──────────────────┘                                                    
       │                                                                
       ▼                                                                
  Dashboard.html  ──▶ Auto-open in browser                              
  (berisi semua keyword, filter client-side)                            
```

### Tahap Eksekusi

| Tahap | Komponen | Deskripsi |
|:-----:|---------|-----------|
| 1 | `SerpCrawler` | *Dork* Google 3 halaman, filter domain `.go.id` / `.ac.id`, simpan ke `SerpResult`. |
| 2 | `PageCrawler` | Render URL target 2× (UA Normal → UA Googlebot) dengan `networkidle2`. Simpan DOM ke `WebPage`. |
| 3 | `SerpAnalyzer` | Hitung skor risiko + context-aware scoring, klasifikasi ancaman, simpan ke `Analysis`. |
| 4 | `printTerminalSummary` | Cetak ringkasan ASCII per-keyword ke terminal. |
| 5 | `generateConsolidatedDashboard` | Render **satu** `Dashboard.html` berisi semua keyword + filter interaktif, lalu buka di tab Chromium. |

## Metodologi Deteksi

### 1. Lexical Risk Score `[0, 1]`

Menilai kecurigaan URL dari struktur lexical-nya:

| Fitur | Bobot |
|-------|:-----:|
| Panjang URL > 80 karakter | +0.2 |
| > 4 karakter khusus (`%`, `=`, `&`, `_`, `-`) | +0.3 |
| Kedalaman path > 4 segmen | +0.2 |
| Mengandung keyword judi (`slot`, `gacor`, `togel`, `rtp`, `maxwin`, `pragmatic`, `zeus`, `toto`) | +0.5 |

### 2. Mismatch Score `[0, 1]`

`mismatchScore = 1 − CosineSimilarity(SERP_snippet, DOM_normal)`

Nilai mendekati **1** → konten halaman sangat berbeda dari yang dijanjikan snippet Google → indikasi **SERP Spam**.

### 3. Cloaking Indicator

`CosineSimilarity(DOM_normal, DOM_googlebot) < 0.7` **DAN** `|DOM_googlebot| > 500 karakter`

Server target menyajikan konten berbeda pada Googlebot dibanding pengunjung biasa → **Cloaking**.

### 4. Context-Aware Scoring (Edukasi vs Promosi)

Banyak halaman `.go.id` / `.ac.id` yang legitim membahas judol dalam konteks **sosialisasi, penelitian, berita penindakan, atau kampanye anti-judi** — halaman seperti ini tetap mengandung keyword judi tapi **bukan** defacement. Untuk menghindari *false-positive*, analyzer menghitung dua sinyal konteks tambahan:

- **`educationalScore`** — jumlah frasa edukatif/akademik yang cocok: `bahaya`, `dampak`, `sosialisasi`, `pencegahan`, `skripsi`, `jurnal`, `kominfo`, `anti-judi`, `penindakan`, `rehabilitasi`, dll.
- **`promotionalScore`** — jumlah frasa CTA khas situs judi: `daftar sekarang`, `link alternatif`, `minimal deposit`, `bonus new member`, `rtp live`, `gacor hari ini`, `wd cepat`, dll.

Sinyal ini dihitung pada gabungan *title + H1 + body text* untuk akurasi yang lebih tinggi.

### 5. Decision Tree Klasifikasi

```
IF isCloakingDetected
    → Cloaking

ELSE IF mismatchScore ≥ 0.8 AND lexical > 0.4 AND promotionalScore ≥ 1
    → RSP/Redirect

ELSE IF mismatchScore ≥ 0.75 AND promotionalScore > educationalScore
    → SERP Spam

ELSE IF keyword judi terdeteksi di DOM normal:
    IF promotionalScore ≥ 2 AND promotionalScore > educationalScore
        → Web Defacement Ringan     (injeksi promosi judi nyata)
    ELSE IF educationalScore ≥ 2
        → Normal                      (konten edukasi/sosialisasi/penelitian)
    ELSE
        → Normal                      (abu-abu, flag untuk verifikasi manual)

ELSE
    → Normal
```

## Struktur Proyek

```
crawling-engine/
├── src/
│   ├── config/
│   │   ├── database.ts          # Koneksi MongoDB
│   │   ├── proxy.ts             # Daftar proxy (opsional)
│   │   └── puppeteer.ts         # User-Agent konstanta
│   ├── core/
│   │   ├── browserPool.ts       # Singleton browser + Bablosoft fingerprint
│   │   └── concurrency.ts       # p-limit wrapper
│   ├── models/
│   │   ├── Analysis.ts          # Hasil klasifikasi ancaman
│   │   ├── SerpResult.ts        # URL hasil Google SERP
│   │   └── WebPage.ts           # DOM dual-mode (normal + googlebot)
│   ├── services/
│   │   ├── serpCrawler.ts       # Tahap 1: Google dorking
│   │   ├── pageCrawler.ts       # Tahap 2: Dual-mode crawl
│   │   ├── serpAnalyzer.ts      # Tahap 3: Threat scoring
│   │   └── reportGenerator.ts   # Tahap 4: HTML dashboard
│   ├── utils/
│   │   ├── captchaDetector.ts
│   │   ├── delay.ts
│   │   ├── retry.ts
│   │   └── urlNormalizer.ts
│   ├── types/
│   └── index.ts                 # Entry point pipeline
├── data/                         # Profil browser & engine Bablosoft (auto-generated, .gitignored)
├── dist/                         # Output tsc (.gitignored)
├── Dashboard.html               # Laporan konsolidasi (auto-generated, .gitignored)
├── .env                          # Variabel environment (.gitignored — JANGAN COMMIT)
├── .env.example                 # Template environment (di-commit sebagai referensi)
├── .gitignore
├── README.md
├── CLAUDE.md                     # Konteks untuk Claude Code / AI coding agent
├── package.json
└── tsconfig.json
```

## Prasyarat

- **Node.js** ≥ 18
- **MongoDB** ≥ 6 (lokal atau remote)
- **RAM** ≥ 4 GB (direkomendasikan 8 GB karena render DOM dual-mode)
- **OS**: Windows 10/11, macOS, atau Linux dengan GUI (Bablosoft `headless: false`)
- Koneksi internet stabil untuk *fetch fingerprint* dari server Bablosoft

## Instalasi

```bash
# 1. Clone repository
git clone https://github.com/<username>/crawling-engine.git
cd crawling-engine

# 2. Install dependencies
npm install
# atau
yarn install

# 3. Siapkan file environment
cp .env.example .env     # lalu edit sesuai kebutuhan
```

## Konfigurasi

Salin template `.env.example` ke `.env` dan isi sesuai kebutuhan:

```bash
cp .env.example .env
```

Isi `.env`:

```ini
# Koneksi MongoDB (lokal atau remote)
MONGO_URI=mongodb://localhost:27017/serp_crawler

# Maksimum tab paralel saat crawling halaman target
# Nilai aman untuk laptop standar: 2
MAX_CONCURRENCY=2
```

> **Catatan keamanan**: `.env` sudah masuk dalam `.gitignore` sehingga tidak akan ter-commit. **Jangan pernah** push kredensial MongoDB production ke repository publik. Jika sudah sempat terekspos, rotasi password segera.

### Opsional: Proxy

Edit [src/config/proxy.ts](src/config/proxy.ts) untuk menambahkan daftar proxy (fitur ini belum aktif di pipeline utama, tersedia untuk ekstensi manual).

## Cara Pakai

### Single Keyword

```bash
npm run dev "slot"
```

### Batch Multi-Keyword

```bash
npm run dev "slot" "gacor" "togel" "judi" "rtp"
```

Setiap keyword akan diproses secara berurutan dengan jeda 5 detik antar keyword agar tidak memicu rate-limit Google.

### Build Produksi

```bash
npm run build      # kompilasi TypeScript → dist/
npm start          # jalankan versi terkompilasi
```

### Menghadapi CAPTCHA

Jika Google menampilkan CAPTCHA, pipeline **otomatis di-pause**. Selesaikan CAPTCHA di jendela Chromium yang terbuka, dan pipeline akan lanjut sendiri.

## Output

### 1. Terminal Summary (ASCII)

```
==================================================
      📈 RINGKASAN ANCAMAN (TERMINAL VIEW)
==================================================
Total URL Dianalisis : 27
Rata-rata Mismatch   : 0.73
Rata-rata Lexical    : 0.42

NORMAL          | ████░░░░░░░░░░░░░░░░ | 5 URL (19%)
DEFACEMENT      | ██████░░░░░░░░░░░░░░ | 8 URL (30%)
CLOAKING        | █████░░░░░░░░░░░░░░░ | 7 URL (26%)
RSP_REDIRECT    | ███░░░░░░░░░░░░░░░░░ | 4 URL (15%)
SERP_SPAM       | ██░░░░░░░░░░░░░░░░░░ | 3 URL (11%)
==================================================
```

### 2. HTML Dashboard Konsolidasi (Satu File)

Di akhir pipeline, **satu** file `Dashboard.html` dihasilkan di root proyek berisi hasil dari seluruh keyword yang diproses. Dashboard bersifat interaktif (seluruh filter bekerja *client-side*, tidak perlu server):

| Komponen | Isi |
|---------|-----|
| Filter | **Keyword**, **Domain**, **Kategori Ancaman**, dan **Pencarian URL** (text input) + tombol Reset. |
| Stat cards | Total URL, situs terdampak, rata-rata Mismatch, rata-rata Lexical — semua otomatis update sesuai filter. |
| Doughnut Chart | Distribusi 5 kategori ancaman. |
| Bar Chart | Perbandingan Mismatch vs Lexical Risk untuk 15 URL teratas pada filter aktif. |
| Tabel | URL + keyword (chip), badge kategori berwarna, skor risiko, dan **saran mitigasi spesifik** per kategori. |

File dibuka otomatis sebagai tab baru di Chromium saat pipeline selesai.

## Skema Database

### `SerpResult`
| Field | Tipe | Keterangan |
|-------|------|-----------|
| `keyword` | String (indexed) | Keyword input |
| `url` | String | URL target |
| `title` | String | Judul dari SERP |
| `snippet` | String | Snippet dari Google |
| `position` | Number | Posisi global (1-30) |
| `domain` | String (indexed) | Hostname |

*Unique index:* `(keyword, url)`

### `WebPage`
| Field | Tipe | Keterangan |
|-------|------|-----------|
| `url` | String (unique) | URL target |
| `title`, `description`, `h1` | String / String[] | Metadata DOM |
| `htmlNormal` | String | DOM saat UA = browser normal |
| `htmlGooglebot` | String | DOM saat UA = Googlebot |
| `isCloakingDetected` | Boolean | Hasil deteksi cloaking |
| `mismatchScore` | Number | Skor mismatch `[0, 1]` |

### `Analysis`
| Field | Tipe | Keterangan |
|-------|------|-----------|
| `keyword` | String (indexed) | Keyword input |
| `analyzedUrlCount` | Number | Jumlah URL yang berhasil dianalisis |
| `threatResults` | Array\<ThreatResult\> | Detail per URL (skor, kategori, evidence, remediation) |
| `analyzedAt` | Date | Timestamp analisis |

## Disclaimer

Proyek ini dikembangkan untuk **tujuan penelitian keamanan siber defensif** dan **audit kerentanan domain pemerintah/akademik Indonesia**.

- **Hanya gunakan pada domain yang Anda miliki otoritasnya**, atau dalam konteks penelitian akademik yang etis.
- Penulis **tidak bertanggung jawab** atas penyalahgunaan *tool* ini untuk aktivitas ilegal, termasuk namun tidak terbatas pada: *scraping* masif yang melanggar ToS Google, akses tidak sah, atau rekayasa sosial.
- Frekuensi *crawling* wajib dijaga tetap wajar. Pipeline sudah menerapkan jeda 5 detik antar keyword dan delay random 2–4 detik antar halaman SERP.
- Hasil deteksi bersifat **indikatif**. Verifikasi manual oleh analis keamanan tetap diperlukan sebelum mengambil tindakan.

## Lisensi

MIT © 2025 — Silakan fork, modifikasi, dan kontribusi.

---

**Dibangun untuk membantu pemulihan reputasi domain publik Indonesia.** 🇮🇩
