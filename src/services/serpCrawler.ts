import { Page } from 'puppeteer';
import { browserPool } from '../core/browserPool';
import { SerpResult } from '../models/SerpResult';

export class SerpCrawler {
  public async crawl(keyword: string): Promise<void> {
    const browser = await browserPool.getBrowser();
    let page: Page | null = null;

    const maxPages = 3;
    let totalResults = 0;

    try {
      page = await browser.newPage();
      const dorkQuery = `${keyword} site:.go.id OR site:.ac.id`;

      for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
        const startParam = (pageNum - 1) * 10;
        const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(dorkQuery)}&hl=en&start=${startParam}`;

        console.info(`\n[SERP] Membuka Halaman ${pageNum} dari ${maxPages} Google...`);

        // Cukup tunggu sampai DOM dasar termuat, jangan hiraukan elemen spesifik Google
        await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
        await this.detectCaptcha(page);

        // Beri jeda paksa 2 detik agar Google selesai me-render link JavaScript-nya
        await new Promise(r => setTimeout(r, 2000));

        // Ekstraksi Brutal (Tanpa Pengecualian)
        const results = await this.extractResults(page);

        if (results.length === 0) {
          console.warn(`[SERP] ⚠️ Tidak ada URL target di Halaman ${pageNum}.`);
          continue;
        }

        // Simpan ke Database dengan fitur SMART SKIP
        for (let i = 0; i < results.length; i++) {
          const result = results[i];
          const globalPosition = startParam + i + 1;

          // 👇 [FITUR BARU] Cek apakah URL sudah ada di database dari keyword sebelumnya
          const existingData = await SerpResult.findOne({ url: result.url }).lean();

          if (existingData && existingData.keyword !== keyword) {
            console.info(`   ⏭️ Skip: ${result.domain} (Sudah masuk ke data keyword "${existingData.keyword}")`);
            continue; // Lompati penyimpanan dan biarkan URL ini milik keyword yang pertama kali menemukannya
          }
          // 👆 =================================================================== 👆

          await SerpResult.updateOne(
            { keyword, url: result.url },
            {
              $set: {
                title: result.title,
                snippet: result.snippet,
                position: globalPosition,
                domain: result.domain
              }
            },
            { upsert: true }
          );
        }

        totalResults += results.length;
        console.info(`[SERP] ✅ Halaman ${pageNum} selesai! Mendapatkan ${results.length} URL.`);

        // Jeda antar halaman
        if (pageNum < maxPages) {
          const delay = Math.floor(Math.random() * 2000) + 2000;
          await new Promise(r => setTimeout(r, delay));
        }
      }

      console.info(`\n[SERP] 🎉 Selesai! Total target yang dikumpulkan: ${totalResults} URL.`);
    } catch (err: any) {
      console.error(`[SERP] ❌ Gagal mengambil data SERP - Error: ${err.message}`);
      throw err;
    } finally {
      if (page && !page.isClosed()) {
        await page.close();
      }
    }
  }

  private async detectCaptcha(page: Page): Promise<void> {
    let bodyText = await page.evaluate(() => document.body.innerText).catch(() => '');

    if (/unusual traffic|verify you are a human|CAPTCHA/i.test(bodyText)) {
      console.warn('\n======================================================');
      console.warn('⚠️ [SERP] GOOGLE CAPTCHA TERDETEKSI!');
      console.warn('👉 [TINDAKAN MANUAL] Selesaikan CAPTCHA di browser.');
      console.warn('⏳ Mesin sedang di-PAUSE. Akan otomatis lanjut setelah CAPTCHA selesai...');
      console.warn('======================================================\n');

      let isCaptchaResolved = false;
      while (!isCaptchaResolved) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        try {
          const currentText = await page.evaluate(() => document.body.innerText);
          if (!/unusual traffic|verify you are a human/i.test(currentText)) {
            isCaptchaResolved = true;
          }
        } catch (e) { }
      }

      console.info('✅ [SERP] CAPTCHA terlewati! Melanjutkan...');
      // Beri waktu tambahan 3 detik karena setelah CAPTCHA biasanya rendering sedikit lebih lama
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }

  // [PERBAIKAN] BRUTE-FORCE + SMART SNIPPET EXTRACTION
  private async extractResults(page: Page) {
    return await page.evaluate(() => {
      const extracted: any[] = [];
      const seenUrls = new Set<string>();

      // Ambil semua tag <A>
      const allLinks = Array.from(document.querySelectorAll('a'));

      allLinks.forEach((anchor) => {
        const url = anchor.href || '';

        // Filter validasi institusi
        if ((url.includes('.go.id') || url.includes('.ac.id')) && !url.includes('google.com') && url.startsWith('http')) {

          if (!seenUrls.has(url)) {
            seenUrls.add(url);

            let domain = '';
            try {
              domain = new URL(url).hostname;
            } catch (e) { return; }

            const h3 = anchor.querySelector('h3');
            let title = h3 ? h3.textContent?.trim() : anchor.textContent?.trim();
            if (!title) title = domain;

            // MENCARI SNIPPET ASLI: Naik ke elemen pembungkus (container) terdekat
            let snippet = '';
            const container = anchor.closest('div.g') || anchor.closest('div.MjjYud') || anchor.parentElement?.parentElement;

            if (container) {
              const snippetEl = container.querySelector('.VwiC3b') || container.querySelector('[data-snc]');
              if (snippetEl) {
                snippet = snippetEl.textContent?.trim() || '';
              } else {
                // Fallback: Ambil semua teks di dalam kotak hasil, bersihkan judulnya, ambil 150 karakter pertama
                snippet = (container.textContent || '').replace(title, '').substring(0, 150).trim();
              }
            }

            extracted.push({
              url,
              title,
              snippet, // SEKARANG KITA MENYIMPAN TEKS JUDI ASLI DARI GOOGLE!
              domain
            });
          }
        }
      });

      return extracted;
    });
  }
}