import natural from 'natural';
import { SerpResult } from '../models/SerpResult';
import { WebPage } from '../models/WebPage';
import { Analysis, ThreatCategory } from '../models/Analysis'; // Import Enum

export class SerpAnalyzer {

  // Ekstrak plain text dari HTML DOM untuk dianalisis
  private extractText(html: string): string {
    if (!html) return '';

    // [PERBAIKAN NLP 1] Hapus tag <script> dan <style> BESERTA isinya terlebih dahulu
    // Jika tidak, sintaks JavaScript/CSS akan ikut terhitung sebagai kata (merusak Cosine Similarity)
    let cleanHtml = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ');
    cleanHtml = cleanHtml.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ');

    // Hapus sisa tag HTML (<div...>, <a...>)
    const text = cleanHtml.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    return text;
  }

  /**
   * [FITUR BARU] Context Scorer — membedakan konten edukasi/sosialisasi/penelitian
   * tentang bahaya judol vs injeksi promosi situs judi.
   *
   * Banyak halaman .go.id / .ac.id legitim membahas judol dalam konteks:
   *   - sosialisasi & kampanye anti-judi (humas kementerian/pemda)
   *   - skripsi / jurnal / artikel ilmiah
   *   - berita penindakan & razia
   *   - penyuluhan kesadaran hukum
   * Halaman seperti ini MENGANDUNG keyword judi tapi BUKAN defacement.
   *
   * Sebaliknya, halaman defacement/injeksi selalu menyertakan frasa CTA
   * ("daftar sekarang", "link alternatif", "minimal deposit", "bonus new member").
   */
  private getContextScores(text: string, title: string, h1: string[]): {
    educationalScore: number;
    promotionalScore: number;
  } {
    const fullContent = `${title} ${h1.join(' ')} ${text}`.toLowerCase();

    // Sinyal konteks edukasi / sosialisasi / peringatan / akademik / penindakan
    const educationalMarkers = [
      'bahaya', 'dampak', 'sosialisasi', 'edukasi', 'mengedukasi',
      'larangan', 'dilarang', 'hindari', 'menghindari', 'waspada', 'mewaspadai',
      'korban', 'mencegah', 'pencegahan', 'penyuluhan', 'kampanye',
      'anti judi', 'anti-judi', 'melawan judi', 'berantas', 'pemberantasan',
      'penelitian', 'jurnal', 'makalah', 'skripsi', 'tesis', 'disertasi',
      'artikel ilmiah', 'abstrak', 'pendahuluan', 'kesimpulan', 'daftar pustaka',
      'undang-undang', 'pidana', 'hukum', 'kominfo', 'ojk', 'polri', 'satgas',
      'razia', 'penindakan', 'kecanduan', 'adiktif', 'rehabilitasi',
      'psikologi', 'mahasiswa', 'siswa', 'seminar', 'webinar', 'literasi',
      'kesadaran', 'merugikan', 'kerugian sosial', 'dosa', 'haram', 'tobat',
      'pemuda', 'generasi muda', 'fenomena', 'studi kasus', 'tinjauan',
      'perspektif', 'analisis', 'berita', 'kegiatan', 'kunjungan'
    ];

    // Sinyal konteks promosi situs judi (CTA khas halaman defacement/injeksi)
    const promotionalMarkers = [
      'daftar sekarang', 'daftar di sini', 'daftar disini', 'daftar gratis',
      'login sekarang', 'silahkan login', 'deposit', 'withdraw', 'wd cepat',
      'minimal deposit', 'min depo', 'bonus new member', 'bonus deposit',
      'bonus harian', 'cashback', 'link alternatif', 'situs resmi',
      'agen resmi', 'bandar resmi', 'bandar terpercaya', 'terpercaya',
      'jackpot', 'maxwin', 'rtp live', 'rtp slot', 'bocoran rtp',
      'gacor hari ini', 'bocoran pola', 'pola gacor', 'jam gacor',
      'slot online', 'judi online terpercaya', 'togel online', 'bo slot',
      'situs slot', 'link slot', 'akun pro', 'server luar', 'server thailand',
      'saldo terjamin', 'klik disini', 'klik di sini', 'buruan daftar',
      'claim bonus', 'hubungi cs', 'livechat 24', 'whatsapp admin',
      'promo menarik', 'promo gacor', 'gampang menang', 'anti rungkad'
    ];

    let educationalScore = 0;
    for (const marker of educationalMarkers) {
      if (fullContent.includes(marker)) educationalScore++;
    }

    let promotionalScore = 0;
    for (const marker of promotionalMarkers) {
      if (fullContent.includes(marker)) promotionalScore++;
    }

    return { educationalScore, promotionalScore };
  }

  private getRemediation(category: string): string {
    const cat = category.toUpperCase();
    if (cat.includes('CLOAKING')) {
      return "Kritis: Hacker memanipulasi .htaccess atau konfigurasi web server (Nginx/Apache). Segera periksa rule URL Rewrite yang mendeteksi 'Googlebot' dan hapus rule tersebut.";
    }
    else if (cat.includes('SERP_SPAM')) {
      return "Sedang: Website disusupi halaman/artikel SEO Judi. Hapus halaman tersebut, amankan form upload/komentar, dan gunakan fitur 'Removals' di Google Search Console untuk menghapus cache Google.";
    }
    else if (cat.includes('RSP_REDIRECT')) {
      return "Tinggi: Terdeteksi injeksi JavaScript berbahaya. Periksa file header.php, footer.php, atau file JS global. Cari script obfuscated yang mengandung 'window.location' dan hapus.";
    }
    else if (cat.includes('DEFACEMENT')) {
      return "Kritis: Tampilan halaman index (depan) telah diganti oleh hacker. Segera restore dari backup bersih, ubah seluruh password cPanel/Database, dan update core CMS (WordPress/Joomla).";
    }
    return "Aman: Tidak diperlukan tindakan mitigasi saat ini.";
  }

  // Hitung Lexical Risk Score (Bab 3.5.1)
  private calculateLexicalScore(url: string): number {
    let score = 0;
    try {
      const parsedUrl = new URL(url);

      // f1: Panjang URL berlebih
      if (url.length > 80) score += 0.2;

      // f2: Jumlah karakter khusus (mendeteksi parameter aneh/RSP)
      const specialChars = url.match(/[%=&_\-]/g);
      if (specialChars && specialChars.length > 4) score += 0.3;

      // f4: Kedalaman path (filter string kosong agar // tidak terhitung ganda)
      const pathDepth = parsedUrl.pathname.split('/').filter(Boolean).length;
      if (pathDepth > 4) score += 0.2;

      // f8: Keyword sensitif perjudian di struktur URL (Path & Query)
      if (/(slot|gacor|togel|judi|rtp|maxwin|pragmatic|zeus|toto)/i.test(parsedUrl.href)) {
        score += 0.5;
      }
    } catch (e) {
      return 1; // Jika URL malformed
    }
    return Math.min(score, 1);
  }

  // [PERBAIKAN NLP 2] Hitung Cosine Similarity sesungguhnya dengan Term Frequency
  private calculateCosineSimilarity(text1: string, text2: string): number {
    if (!text1 || !text2) return 0;

    const tokenizer = new natural.WordTokenizer();
    const vec1 = tokenizer.tokenize(text1) || [];
    const vec2 = tokenizer.tokenize(text2) || [];

    // Daftar stopwords Bahasa Indonesia yang diperluas
    const stopWords = new Set(['dan', 'di', 'yang', 'untuk', 'pada', 'ke', 'dari', 'ini', 'itu', 'dengan', 'dalam', 'sebagai', 'adalah', 'atau']);

    const filterWords = (words: string[]) => words.filter(w => !stopWords.has(w) && w.length > 2);
    const cleanVec1 = filterWords(vec1);
    const cleanVec2 = filterWords(vec2);

    if (cleanVec1.length === 0 || cleanVec2.length === 0) return 0;

    // Buat vektor frekuensi kata (Term Frequency)
    const tf1: Record<string, number> = {};
    const tf2: Record<string, number> = {};
    const uniqueWords = new Set<string>();

    cleanVec1.forEach(w => { tf1[w] = (tf1[w] || 0) + 1; uniqueWords.add(w); });
    cleanVec2.forEach(w => { tf2[w] = (tf2[w] || 0) + 1; uniqueWords.add(w); });

    // Hitung perkalian titik (Dot Product) dan Magnitudo Vektor
    let dotProduct = 0;
    let mag1 = 0;
    let mag2 = 0;

    uniqueWords.forEach(w => {
      const val1 = tf1[w] || 0;
      const val2 = tf2[w] || 0;
      dotProduct += val1 * val2;
      mag1 += val1 * val1;
      mag2 += val2 * val2;
    });

    if (mag1 === 0 || mag2 === 0) return 0;
    return dotProduct / (Math.sqrt(mag1) * Math.sqrt(mag2));
  }

  public async analyze(keyword: string): Promise<void> {
    const serpResults = await SerpResult.find({ keyword }).lean();
    if (!serpResults.length) {
      console.warn('Tidak ada data SERP untuk dianalisis');
      return;
    }

    const pages = await WebPage.find({ url: { $in: serpResults.map((r) => r.url) } }).lean();
    const threatResults = [];

    for (const serp of serpResults) {
      const page = pages.find((p) => p.url === serp.url);
      if (!page) continue;

      // 1. Ekstraksi Teks (Pembersihan HTML Cerdas)
      const tSerp = `${serp.title} ${serp.snippet}`.toLowerCase();
      const tNormal = this.extractText(page.htmlNormal);
      const tBot = this.extractText(page.htmlGooglebot);

      // 2. Lexical Risk Score (Bab 3.5.1)
      const lexicalRiskScore = this.calculateLexicalScore(page.url);

      // 3. Mismatch Score (Bab 3.5.2) -> 1 - Cosine Similarity
      const serpSimilarity = this.calculateCosineSimilarity(tSerp, tNormal);
      const mismatchScore = parseFloat((1 - serpSimilarity).toFixed(2));

      // 4. Cloaking Indicator (Bab 3.5.3)
      const botSimilarity = this.calculateCosineSimilarity(tNormal, tBot);

      // Toleransi Cloaking diperketat: Similarity < 0.7 dan pastikan Googlebot merender setidaknya isi DOM minimal 500 karakter
      const isCloakingDetected = botSimilarity < 0.7 && page.htmlGooglebot.length > 500;

      // Update data di WebPage terlebih dahulu
      await WebPage.updateOne(
        { _id: page._id },
        { $set: { mismatchScore, isCloakingDetected } }
      );

      // 5. Aturan Klasifikasi Akhir (Bab 3.5.4) menggunakan [Enum]
      let threatCategory = ThreatCategory.NORMAL;
      const evidence: string[] = [];

      // Pemeriksaan Keyword Judi Daring Target
      const targetKeywords = ['slot', 'gacor', 'togel', 'judi', 'rtp', 'maxwin', 'pragmatic', 'zeus', 'toto'];
      const hasGamblingInNormal = targetKeywords.some(k => tNormal.includes(k));
      const hasGamblingInBot = targetKeywords.some(k => tBot.includes(k));

      // [FITUR BARU] Hitung sinyal konteks (edukasi vs promosi) untuk membedakan
      // konten sosialisasi/penelitian anti-judi vs injeksi promosi situs judi.
      const { educationalScore, promotionalScore } = this.getContextScores(
        tNormal,
        page.title || '',
        page.h1 || []
      );

      // [PERBAIKAN LOGIKA] Hierarki Prioritas Analisis (Decision Tree)
      if (isCloakingDetected) {
        threatCategory = ThreatCategory.CLOAKING;
        evidence.push(`Perbedaan DOM drastis (Similarity: ${(botSimilarity * 100).toFixed(1)}%).`);
        if (!hasGamblingInNormal && hasGamblingInBot) {
          evidence.push('Indikasi kuat konten judi disembunyikan dari pengunjung biasa, tetapi ditampilkan ke Googlebot.');
        }
      } else if (mismatchScore >= 0.8 && lexicalRiskScore > 0.4 && promotionalScore >= 1) {
        threatCategory = ThreatCategory.RSP_REDIRECT;
        evidence.push(`Skor Mismatch sangat tinggi (${mismatchScore}) + URL mencurigakan (${lexicalRiskScore}) + ${promotionalScore} frasa promosi. Halaman kemungkinan reflektif/redirect.`);
      } else if (mismatchScore >= 0.75 && promotionalScore > educationalScore) {
        threatCategory = ThreatCategory.SERP_SPAM;
        evidence.push(`Snippet SERP tidak selaras dengan konten halaman (mismatch ${mismatchScore}); dominasi frasa promosi (${promotionalScore}) > edukasi (${educationalScore}).`);
      } else if (hasGamblingInNormal) {
        // [FITUR BARU] Pembeda: injeksi promosi judi vs konten edukasi/sosialisasi anti-judi.
        // Defacement sebenarnya HARUS mengandung CTA/frasa promosi (link alternatif,
        // minimal deposit, bonus new member, dst). Tanpa itu, kemungkinan besar
        // halaman edukatif/penelitian/berita yang sah.
        if (promotionalScore >= 2 && promotionalScore > educationalScore) {
          threatCategory = ThreatCategory.DEFACEMENT;
          evidence.push(`Kata kunci judi + ${promotionalScore} frasa promosi (CTA/link/bonus) terdeteksi, mendominasi sinyal edukasi (${educationalScore}). Indikasi kuat injeksi konten promosi judi.`);
        } else if (educationalScore >= 2 && educationalScore >= promotionalScore) {
          // Konten membahas judol untuk tujuan edukatif/sosialisasi/penelitian — BUKAN defacement.
          threatCategory = ThreatCategory.NORMAL;
          evidence.push(`Keyword judi muncul dalam konteks edukasi/sosialisasi/penelitian (sinyal edukasi: ${educationalScore}, promosi: ${promotionalScore}). Bukan defacement.`);
        } else {
          // Abu-abu: keyword judi muncul tapi sinyal promosi & edukasi sama-sama lemah.
          // Default ke NORMAL untuk menghindari false-positive; analis dapat meninjau lewat evidence.
          threatCategory = ThreatCategory.NORMAL;
          evidence.push(`Keyword judi terdeteksi tanpa konteks promosi yang dominan (promosi: ${promotionalScore}, edukasi: ${educationalScore}). Perlu verifikasi manual.`);
        }
      }

      threatResults.push({
        url: page.url,
        lexicalRiskScore,
        mismatchScore,
        isCloakingDetected,
        threatCategory,
        evidence,
        remediation: this.getRemediation(threatCategory) // <--- BARIS INI YANG DITAMBAHKAN
      });
    }

    // Simpan ke Reporting Collection (Analysis)
    await Analysis.updateOne(
      { keyword },
      {
        $set: {
          analyzedUrlCount: threatResults.length,
          threatResults,
          analyzedAt: new Date()
        }
      },
      { upsert: true }
    );

    console.info(`✅ Analisis ancaman keyword "${keyword}" selesai! (${threatResults.length} URL berhasil diklasifikasi)`);
  }
}