# CLAUDE.md

Panduan konteks untuk Claude Code (claude.ai/code) saat bekerja pada repository ini.

---

## Gambaran Proyek

**SERP Crawler** adalah *pipeline* TypeScript untuk mendeteksi **web defacement ringan**, **cloaking**, dan **SERP spam injection** pada domain `.go.id` dan `.ac.id` yang disusupi konten judi daring. Pipeline melakukan Google dorking → dual-mode headless crawling (UA Normal + UA Googlebot) → NLP scoring → klasifikasi ancaman → dashboard HTML interaktif.

**Target domain:** hanya `.go.id` dan `.ac.id` (hardcoded di `SerpCrawler.extractResults()`).
**Bahasa codebase:** komentar dan log menggunakan Bahasa Indonesia.

## Perintah Pengembangan

```bash
npm run dev "keyword1" "keyword2"   # Jalankan pipeline (mode dev, ts-node-dev + auto-reload)
npm run build                        # Kompilasi TypeScript → dist/
npm start                            # Jalankan hasil build dari dist/index.js
```

**Pipeline butuh argumen CLI.** Tanpa argumen, proses akan `process.exit(1)` dengan pesan error. Lihat [src/index.ts:17](src/index.ts#L17).

## Arsitektur

Pipeline berjalan **per-keyword secara serial** (bukan paralel antar keyword), tetapi *URL-level crawling* di dalam satu keyword berjalan paralel dengan batas `MAX_CONCURRENCY` (default 2).

### Alur Eksekusi ([src/index.ts](src/index.ts))

**Per keyword (serial):**
1. `SerpCrawler.crawl(keyword)` — scrape 3 halaman Google dengan dork `keyword site:.go.id OR site:.ac.id`.
2. Ambil URL dari `SerpResult` collection.
3. `PageCrawler.crawl(url)` dipanggil per URL via `pLimit` (lihat [src/core/concurrency.ts](src/core/concurrency.ts)).
4. `SerpAnalyzer.analyze(keyword)` — baca `SerpResult` + `WebPage`, hitung skor (Lexical + Mismatch + Cloaking + Context-aware edukasi/promosi), upsert ke `Analysis`.
5. `printTerminalSummary(keyword)` — cetak ringkasan ASCII ke terminal (bar chart distribusi kategori).

**Setelah semua keyword selesai:**
6. `generateConsolidatedDashboard(processedKeywords)` — query semua `Analysis`, flatten ke satu array, tulis **satu** file `Dashboard.html` di CWD. Data di-*embed* sebagai JSON + difilter *client-side* (keyword/domain/kategori/search).
7. Dashboard dibuka sebagai satu tab baru di Chromium yang sama.

### Komponen Kunci

| File | Tanggung Jawab |
|------|---------------|
| [src/core/browserPool.ts](src/core/browserPool.ts) | Singleton browser via `puppeteer-with-fingerprints` (Bablosoft free tier). `headless: false` adalah **wajib** — Bablosoft crash tanpa GUI. |
| [src/core/concurrency.ts](src/core/concurrency.ts) | Wrapper `p-limit` dengan `MAX_CONCURRENCY` dari `.env`. |
| [src/services/serpCrawler.ts](src/services/serpCrawler.ts) | Google dork + CAPTCHA pause-loop (polling `document.body.innerText` tiap 2 detik, lihat [serpCrawler.ts:87](src/services/serpCrawler.ts#L87)). Fitur "smart skip" pada [serpCrawler.ts:43](src/services/serpCrawler.ts#L43) mencegah duplikasi URL antar keyword. Filter domain `.go.id` / `.ac.id` hardcoded di [serpCrawler.ts:127](src/services/serpCrawler.ts#L127). |
| [src/services/pageCrawler.ts](src/services/pageCrawler.ts) | Dual-mode: kunjungi URL → capture DOM normal → `deleteCookie` + `setUserAgent(Googlebot)` → kunjungi ulang → capture DOM bot. `waitUntil: 'networkidle2'` krusial untuk menangkap injeksi AJAX. |
| [src/services/serpAnalyzer.ts](src/services/serpAnalyzer.ts) | Core scoring: Lexical risk, Mismatch cosine similarity, Cloaking indicator, dan **Context-aware scoring** (`getContextScores()`) yang membedakan edukasi vs promosi untuk mencegah false-positive DEFACEMENT pada halaman sosialisasi anti-judi. Lihat bagian [Metodologi](README.md#metodologi-deteksi) di README. |
| [src/services/reportGenerator.ts](src/services/reportGenerator.ts) | Dua ekspor: `printTerminalSummary(keyword)` (ASCII ke terminal) & `generateConsolidatedDashboard(keywords)` (satu `Dashboard.html` dengan filter client-side + Chart.js doughnut/bar). |

### Dependency Browser Fingerprint

Proyek menggunakan [`puppeteer-with-fingerprints`](https://github.com/CheshireCaat/puppeteer-with-fingerprints), **bukan** `puppeteer` atau `puppeteer-extra` biasa. Konsekuensinya:

- `headless: false` **wajib** — fingerprint extension Bablosoft crash di mode headless.
- Fingerprint di-*fetch* dari server Bablosoft saat pertama kali `getBrowser()` dipanggil. Butuh koneksi internet.
- Profil browser disimpan di `data/profiles/` (auto-generated, jangan di-commit).
- Engine Chromium Bablosoft disimpan di `data/engine/` (besar, jangan di-commit).
- **Jangan override User-Agent saat capture DOM normal** — biarkan fingerprint Bablosoft bekerja. UA hanya di-override ke Googlebot pada mode kedua.

### Dependency NLP

[`natural`](https://github.com/NaturalNode/natural) digunakan hanya untuk `WordTokenizer`. Cosine similarity dihitung manual dengan Term Frequency di [serpAnalyzer.ts:132-168](src/services/serpAnalyzer.ts#L132-L168). Stopword Bahasa Indonesia di-hardcode di [serpAnalyzer.ts:140](src/services/serpAnalyzer.ts#L140).

### Dashboard Konsolidasi (Client-Side Filter)

`generateConsolidatedDashboard()` men-*embed* seluruh `threatResults` (flatten lintas keyword) sebagai `const ALL_THREATS = [...]` di dalam `<script>`, lalu JavaScript di halaman melakukan filter + re-render stat cards, doughnut chart, bar chart, dan tabel pada tiap perubahan filter. Chart.js di-destroy + recreate via `chart.destroy()` agar clean pada re-render. Tidak ada kebutuhan server — file HTML fully self-contained (hanya butuh CDN Chart.js di-load sekali).

Filter yang tersedia: **Keyword**, **Domain**, **Kategori Ancaman** (termasuk opsi `NON_NORMAL` = hanya URL terdampak), dan **Pencarian URL** (substring case-insensitive).

## Model Data (MongoDB / Mongoose)

### Unique Index yang Sensitif

- `WebPage`: `url` adalah unique global — berarti URL yang sama lintas keyword akan **overwrite** DOM lama. Ini sengaja (hemat storage) karena fitur "smart skip" di SerpCrawler mencegah duplikasi keyword.
- `SerpResult`: unique `(keyword, url)` — satu URL boleh muncul pada multiple keyword *secara teknis*, namun smart-skip di SerpCrawler mencegahnya.
- `Analysis`: di-*upsert* per keyword (bukan per URL), seluruh `threatResults` array di-overwrite tiap run.

### Enum `ThreatCategory`

Didefinisikan di [src/models/Analysis.ts:4-10](src/models/Analysis.ts). **Selalu gunakan enum**, jangan string literal — beberapa tempat di `reportGenerator.ts` membandingkan dengan `.toUpperCase().includes(...)` sebagai defense-in-depth untuk data legacy.

## Konfigurasi Environment

`.env` di root proyek (template: `.env.example`):

```ini
MONGO_URI=mongodb://localhost:27017/serp_crawler
MAX_CONCURRENCY=2
```

**`.env` sudah masuk `.gitignore`** — jangan dihapus dari `.gitignore` atau di-commit manual dengan `git add -f`. File `.env` di repo saat development ini berisi kredensial MongoDB live; jika sudah pernah ter-commit ke history, **rotasi password segera** dan purge history dengan `git filter-repo` sebelum push publik.

`.env.example` *di-commit* (ada aturan `!.env.example` di `.gitignore`) sebagai referensi variabel untuk kontributor baru.

## Catatan & Gotchas

- **CAPTCHA handling** adalah *blocking loop* (lihat [serpCrawler.ts:87](src/services/serpCrawler.ts#L87)). Pipeline akan menunggu tak terbatas sampai CAPTCHA selesai. Tidak ada timeout.
- **`headless: false`** berarti pipeline tidak cocok untuk CI/CD atau server headless tanpa xvfb/Xvnc.
- **Graceful shutdown** via `SIGINT` (Ctrl+C) di [index.ts:113](src/index.ts#L113). Browser pool & Mongoose connection ditutup rapi. Namun di `finally` block `main()`, browser **sengaja dibiarkan tetap terbuka** untuk debugging manual.
- **Rate limiting Google** — jeda 2-4 detik random antar halaman SERP, 5 detik antar keyword. Tingkatkan jika sering kena CAPTCHA.
- **`waitUntil: 'networkidle2'`** pada PageCrawler krusial: banyak injeksi judi dimuat asinkron (AJAX/Fetch). Mengubah ke `'domcontentloaded'` akan menyebabkan *false negative*.
- **Extract text cleaner** di `serpAnalyzer.ts:extractText()` menghapus `<script>` dan `<style>` **sebelum** stripping tag — penting untuk akurasi cosine similarity.
- **Context-aware DEFACEMENT check** ([serpAnalyzer.ts:getContextScores](src/services/serpAnalyzer.ts)) — **jangan** kembalikan logika lama "ada keyword judi → DEFACEMENT". Banyak halaman `.go.id`/`.ac.id` legitim (skripsi, sosialisasi, berita penindakan) mengandung keyword judi dan harus tetap `NORMAL`.
- **Dashboard path** di-*save* ke CWD (`process.cwd()`), **bukan** relatif terhadap `__dirname`. Artinya `Dashboard.html` muncul di tempat `npm run dev` dijalankan, bukan di dekat file `.ts`.
- **Proxy list** ([src/config/proxy.ts](src/config/proxy.ts)) sudah disiapkan tapi **belum terintegrasi** ke `browserPool.ts`. Bila perlu, tambahkan `--proxy-server` ke `args` saat launch.

## Konvensi Kode

- **Komentar & log dalam Bahasa Indonesia** — pertahankan gaya ini agar konsisten dengan codebase.
- **Emoji di log** (🚀, ✅, ⚠️, ❌) adalah bagian dari gaya output yang intensional — tahan godaan untuk menghapus atau menambahkan yang tidak perlu.
- **`console.info` / `console.warn` / `console.error`** — pilih sesuai severity, jangan semua jadi `console.log`.
- **Try/catch per URL** — jangan biarkan 1 URL yang gagal merusak antrean (pola ini sudah dipakai di loop `serpResults.map(...)` di `main()`).
- **TypeScript strict mode aktif** (`tsconfig.json`). Hindari `any` kecuali pada hasil `page.evaluate()` yang memang dinamis.

## Saat Menambah Fitur

- **Kategori ancaman baru** → update `ThreatCategory` enum + logika di `serpAnalyzer.analyze()` + `getRemediation()` + kelas CSS badge (`.bg-<KATEGORI>`) + warna `backgroundColor` array di Chart.js + label doughnut di `reportGenerator.ts`. Jangan lupa update helper `normalizeCategory()` di `reportGenerator.ts` agar string kategori baru dipetakan benar.
- **Domain target baru** (selain `.go.id` / `.ac.id`) → edit dork query di [serpCrawler.ts:15](src/services/serpCrawler.ts#L15) + regex filter di [serpCrawler.ts:127](src/services/serpCrawler.ts#L127).
- **Keyword judi baru** → tambah di dua tempat: regex lexical di [serpAnalyzer.ts:122](src/services/serpAnalyzer.ts#L122) dan array `targetKeywords` di [serpAnalyzer.ts:216](src/services/serpAnalyzer.ts#L216).
- **Marker konteks baru** (edukasi atau promosi) → tambahkan ke `getContextScores()` di `serpAnalyzer.ts`. Marker edukasi untuk membebaskan konten sosialisasi/penelitian dari false-positive DEFACEMENT; marker promosi (CTA/"daftar sekarang"/"link alternatif"/dsb) untuk mengkonfirmasi injeksi judi nyata.
- **Field baru di Analysis** → update interface `IThreatResult`, schema Mongoose, `analyze()`, tipe `FlatThreat` di `reportGenerator.ts`, serta kolom tabel & JavaScript filter pada template HTML.
- **Filter dashboard baru** → (a) tambah `<select>` / `<input>` di section `.filters`; (b) tambah field ke logika `applyFilters()`; (c) daftarkan event listener di array `[elKeyword, elDomain, ...]`; (d) reset nilai di `btnReset` handler.

## Yang Sebaiknya Tidak Dilakukan

- ❌ Mengubah `headless: false` menjadi `true` — akan mematikan Bablosoft.
- ❌ Menghapus `deleteCookie()` sebelum switch ke UA Googlebot — cloaking detection akan false positive karena sesi terbawa.
- ❌ Menghapus filter `htmlGooglebot.length > 500` di cloaking detection — banyak server mengembalikan DOM minim ke Googlebot (403 HTML, robots stub) yang menyebabkan false positive.
- ❌ Commit `data/profiles/`, `data/engine/`, `data/run/`, `dist/`, `node_modules/`, `.env`, atau `Dashboard.html` — semua auto-generated dan sudah di `.gitignore`. Jika `.gitignore` perlu diubah, pastikan exception `!.env.example` tetap ada.
- ❌ Mengembalikan per-keyword HTML output (`Dashboard_<keyword>.html`). Dashboard kini **konsolidasi 1 file** dengan filter client-side — lebih mudah dibagikan & di-review.
- ❌ Menjalankan pipeline terhadap domain yang tidak diotorisasi. Lihat bagian Disclaimer di README.
