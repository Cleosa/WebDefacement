import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDatabase } from './config/database';
import { browserPool } from './core/browserPool';
import { SerpCrawler } from './services/serpCrawler';
import { PageCrawler } from './services/pageCrawler';
import { SerpAnalyzer } from './services/serpAnalyzer';
import { SerpResult } from './models/SerpResult';
import { limit } from './core/concurrency';
import { generateConsolidatedDashboard, printTerminalSummary } from './services/reportGenerator';

async function main() {
  // Mengambil SEMUA argumen keyword yang diketik di terminal
  const keywords = process.argv.slice(2);

  if (keywords.length === 0) {
    console.error('❌ Gunakan format: npm run dev "keyword 1" "keyword 2" "keyword 3"');
    process.exit(1);
  }

  try {
    await connectDatabase();

    const serpCrawler = new SerpCrawler();
    const pageCrawler = new PageCrawler();
    const analyzer = new SerpAnalyzer();

    console.info(`\n🚀 [PIPELINE START] Memulai Batch Processing untuk ${keywords.length} Keyword...\n`);

    const processedKeywords: string[] = [];

    for (let i = 0; i < keywords.length; i++) {
      const keyword = keywords[i];

      console.info(`\n=============================================================`);
      console.info(` 🎯 MEMPROSES KEYWORD ${i + 1}/${keywords.length}: "${keyword}"`);
      console.info(`=============================================================`);

      // 1️⃣ Crawl SERP (3 Halaman per keyword)
      console.info('\nTahap 1: SERP Crawling (Mencari target di Google)...');
      await serpCrawler.crawl(keyword);

      // 2️⃣ Ambil URL Target
      const serpResults = await SerpResult.find({ keyword }).lean();
      if (serpResults.length === 0) {
        console.warn(`\n⚠️ Tidak ada URL target yang ditemukan untuk keyword "${keyword}". Melewati ke keyword berikutnya...`);
        continue;
      }

      // 3️⃣ Crawl Halaman Target
      console.info(`\nTahap 2: Dual-Mode Headless Crawling (${serpResults.length} URL target)...`);
      let completedCount = 0;
      await Promise.all(
        serpResults.map((result) =>
          limit(async () => {
            try {
              await pageCrawler.crawl(result.url);
            } catch (err) {
              // Menangkap error per URL agar tidak merusak antrean
            }
            completedCount++;
            console.info(`   -> Progress [${keyword}]: ${completedCount}/${serpResults.length} URL selesai diproses.`);
          })
        )
      );

      // 4️⃣ Analisis Ancaman
      console.info('\nTahap 3: Threat Detection & Risk Scoring...');
      await analyzer.analyze(keyword);

      // 5️⃣ Ringkasan terminal per keyword
      await printTerminalSummary(keyword);
      processedKeywords.push(keyword);

      console.info(`\n✅ [SELESAI] Pemrosesan untuk keyword "${keyword}" telah rampung.`);

      // Beri jeda 5 detik antar keyword agar Google tidak terlalu curiga
      if (i < keywords.length - 1) {
        console.info(`⏳ Jeda 5 detik sebelum memproses keyword berikutnya...`);
        await new Promise(r => setTimeout(r, 5000));
      }
    }

    console.info('\n🎉 [BATCH PIPELINE SELESAI] Seluruh keyword berhasil diproses!');

    // 6️⃣ Generate SATU dashboard konsolidasi (lintas keyword) + buka di browser
    if (processedKeywords.length > 0) {
      console.info('\nTahap 4: Membuat Dashboard Konsolidasi (1 file, dengan filter interaktif)...');
      const dashboardPath = await generateConsolidatedDashboard(processedKeywords);

      if (dashboardPath) {
        console.info('\nTahap 5: Membuka Laporan di Browser...');
        try {
          const browser = await browserPool.getBrowser();
          const reportPage = await browser.newPage();
          const fileUrl = `file:///${dashboardPath.replace(/\\/g, '/')}`;
          await reportPage.goto(fileUrl, { waitUntil: 'domcontentloaded' });
          console.info(`✅ Dashboard dibuka: ${fileUrl}`);
        } catch (err: any) {
          console.warn(`⚠️ Gagal membuka dashboard di browser: ${err.message}`);
        }
      }
    }

  } catch (error: any) {
    console.error('\n❌ [FATAL ERROR] Terjadi kesalahan pada eksekusi pipeline:', error.message);
  } finally {
    console.info('\n[Debug Mode] Mesin selesai dieksekusi. Browser dibiarkan tetap menyala untuk pengecekan manual.');
    console.info('(Tekan Ctrl+C di terminal ini jika Anda ingin mematikan program secara manual)');
  }
}

process.on('SIGINT', async () => {
  console.warn('\n⚠️ Menerima sinyal interupsi (Ctrl+C). Melakukan graceful shutdown...');
  await browserPool.close();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  process.exit(0);
});

main();