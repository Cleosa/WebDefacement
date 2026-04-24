const { plugin } = require('puppeteer-with-fingerprints');
import { Browser } from 'puppeteer';

class BrowserPool {
  private browser: Browser | null = null;

  public async getBrowser(): Promise<Browser> {
    if (!this.browser) {
      console.info('[Browser] Mengambil fingerprint asli (Windows & Chrome) dari server Bablosoft...');
      
      try {
        // 1. Deklarasi eksplisit free tier
        plugin.setServiceKey('');

        // 2. Samakan Tags persis seperti di Shopee
        const fingerprint = await plugin.fetch({
          tags: ['Microsoft Windows', 'Chrome'] 
        });

        plugin.useFingerprint(fingerprint);
        console.info('[Browser] Fingerprint berhasil didapat. Sedang menyalakan mesin...');

        // 3. Samakan Launch mode dan Args persis seperti di Shopee
        this.browser = (await plugin.launch({
          headless: false, // <-- KUNCI UTAMA: Bablosoft butuh false agar ekstensi penyamarannya tidak crash
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--disable-gpu',
            '--no-zygote',
            '--ignore-certificate-errors'
          ]
        })) as unknown as Browser;

        const defaultPages = await this.browser.pages();
        if (defaultPages.length > 0) {
            await defaultPages[0].goto('about:blank');
        }

        this.browser.on('disconnected', () => {
          console.warn('Browser terputus (disconnected)! Mengosongkan pool...');
          this.browser = null; 
        });

      } catch (error: any) {
        console.error('\n❌ [FATAL] GAGAL MENGINISIALISASI BROWSER!');
        console.error('Pesan Error:', error.message);
        throw error; 
      }
    }
    
    return this.browser;
  }

  public async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      console.info('Browser berhasil ditutup dengan aman.');
    }
  }
}

export const browserPool = new BrowserPool();