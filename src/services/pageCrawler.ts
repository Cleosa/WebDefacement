import { Page } from 'puppeteer';
import { browserPool } from '../core/browserPool';
import { WebPage } from '../models/WebPage';

const GOOGLEBOT_UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

export class PageCrawler {
  public async crawl(url: string): Promise<void> {
    const browser = await browserPool.getBrowser();
    let page: Page | null = null;

    try {
      page = await browser.newPage();

      // ===== 1. MODE PENGGUNA NORMAL =====
      // Menggunakan fingerprint bawaan Bablosoft, JANGAN timpa User-Agent di sini.
      
      // [PERBAIKAN] Ubah domcontentloaded menjadi networkidle2.
      // Ini memastikan script judi/defacement yang dimuat secara asinkron (AJAX/Fetch) ikut ter-render sebelum DOM diambil.
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 35000 });

      const normalData = await page.evaluate(() => {
        return {
          title: document.title || '',
          description: document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
          // Ambil H1, bersihkan spasi, dan hilangkan array yang kosong
          h1: Array.from(document.querySelectorAll('h1'))
                .map((el) => el.textContent?.trim() || '')
                .filter(Boolean),
          html: document.documentElement?.outerHTML || ''
        };
      });

      // ===== 2. MODE GOOGLEBOT =====
      // [PERBAIKAN KOTAK PASIR] Bersihkan cookie agar sesi pengunjung normal tidak terbawa ke bot.
      // Ini penting agar server target benar-benar menganggap request ini berasal dari entitas baru (Googlebot).
      const cookies = await page.cookies();
      if (cookies.length > 0) {
        await page.deleteCookie(...cookies);
      }
      await page.setCacheEnabled(false); 

      // Set User-Agent ke Googlebot untuk memancing cloaking
      await page.setUserAgent(GOOGLEBOT_UA); 
      
      // Kunjungi ulang URL yang sama
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 35000 });

      const googlebotHtml = await page.evaluate(() => document.documentElement?.outerHTML || '');

      // ===== 3. SIMPAN KE DATABASE =====
      await WebPage.updateOne(
        { url },
        { 
          $set: { 
            title: normalData.title,
            description: normalData.description,
            h1: normalData.h1,
            htmlNormal: normalData.html,
            htmlGooglebot: googlebotHtml
          } 
        },
        { upsert: true }
      );

      console.info(`[Page] ✅ Crawl sukses Dual-Mode: ${url}`);
    } catch (err: any) {
      // [PERBAIKAN] Tampilkan pesan error spesifik agar WAF block atau Timeout bisa dibedakan saat debugging
      console.error(`[Page] ❌ Gagal crawl ${url} - Error: ${err.message}`);
    } finally {
      // [PERBAIKAN MEMORI] Pastikan tab selalu ditutup, bahkan jika terjadi error di tengah proses `evaluate`
      if (page && !page.isClosed()) {
        await page.close();
      }
    }
  }
}