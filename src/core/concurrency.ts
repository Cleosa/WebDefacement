import pLimit from 'p-limit';
import 'dotenv/config';

// Ambil nilai batas dari .env, jika tidak ada, gunakan default 2.
// Angka 2 sangat aman untuk laptop standar mengingat dual-mode crawling memakan banyak RAM.
const MAX_CONCURRENCY = parseInt(process.env.MAX_CONCURRENCY || '2', 10);

console.info(`[System] Concurrency limit diatur ke: ${MAX_CONCURRENCY} task bersamaan.`);

// Inisialisasi antrean dengan limit yang sudah ditentukan
export const limit = pLimit(MAX_CONCURRENCY);