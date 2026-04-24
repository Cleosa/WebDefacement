// File: src/services/reportGenerator.ts
import fs from 'fs';
import path from 'path';
import { Analysis } from '../models/Analysis';

type FlatThreat = {
    keyword: string;
    url: string;
    domain: string;
    lexicalRiskScore: number;
    mismatchScore: number;
    isCloakingDetected: boolean;
    threatCategory: string;
    categoryNormalized: string;
    evidence: string[];
    remediation: string;
    analyzedAt: string;
};

function normalizeCategory(raw: string): string {
    const up = String(raw || 'NORMAL').toUpperCase();
    if (up.includes('SPAM')) return 'SERP_SPAM';
    if (up.includes('RSP') || up.includes('REDIRECT')) return 'RSP_REDIRECT';
    if (up.includes('CLOAKING')) return 'CLOAKING';
    if (up.includes('DEFACEMENT')) return 'DEFACEMENT';
    return 'NORMAL';
}

function safeDomain(url: string): string {
    try {
        return new URL(url).hostname;
    } catch {
        return url;
    }
}

/**
 * Print ringkasan ASCII per-keyword ke terminal.
 * Dipanggil setelah tahap analisis selesai untuk tiap keyword.
 */
export async function printTerminalSummary(keyword: string): Promise<void> {
    const hasil = await Analysis.findOne({ keyword }).lean();
    if (!hasil || !hasil.threatResults) return;

    const threats = hasil.threatResults;
    const total = threats.length;

    const stats: Record<string, number> = {
        NORMAL: 0, DEFACEMENT: 0, CLOAKING: 0, RSP_REDIRECT: 0, SERP_SPAM: 0
    };
    let totalMismatch = 0, totalLexical = 0;

    threats.forEach((t: any) => {
        stats[normalizeCategory(t.threatCategory)]++;
        totalMismatch += t.mismatchScore || 0;
        totalLexical += t.lexicalRiskScore || 0;
    });

    const avgMismatch = total > 0 ? (totalMismatch / total).toFixed(2) : '0';
    const avgLexical = total > 0 ? (totalLexical / total).toFixed(2) : '0';

    console.info('\n==================================================');
    console.info(`      📈 RINGKASAN ANCAMAN: "${keyword}"`);
    console.info('==================================================');
    console.info(`Total URL Dianalisis : ${total}`);
    console.info(`Rata-rata Mismatch   : ${avgMismatch}`);
    console.info(`Rata-rata Lexical    : ${avgLexical}\n`);

    for (const [category, count] of Object.entries(stats)) {
        const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
        const barLength = Math.round((percentage / 100) * 20);
        const bar = '█'.repeat(barLength).padEnd(20, '░');
        console.info(`${category.padEnd(15)} | ${bar} | ${count} URL (${percentage}%)`);
    }
    console.info('==================================================\n');
}

/**
 * Generate satu dashboard HTML konsolidasi yang memuat seluruh hasil
 * analisis dari semua keyword, lengkap dengan filter interaktif
 * (keyword, domain, kategori, dan pencarian teks).
 */
export async function generateConsolidatedDashboard(keywords: string[]): Promise<string> {
    console.info(`\n📊 Menyiapkan dashboard konsolidasi untuk ${keywords.length} keyword...`);

    const analyses = await Analysis.find({ keyword: { $in: keywords } }).lean();
    if (!analyses.length) {
        console.warn('⚠️ Tidak ada data analisis ditemukan. Dashboard dibatalkan.');
        return '';
    }

    // Flatten semua threat + lampirkan keyword & domain ke tiap baris
    const allThreats: FlatThreat[] = [];
    for (const a of analyses) {
        const analyzedAt = new Date(a.analyzedAt || a.createdAt || Date.now()).toISOString();
        for (const t of (a.threatResults || [])) {
            allThreats.push({
                keyword: a.keyword,
                url: t.url,
                domain: safeDomain(t.url),
                lexicalRiskScore: t.lexicalRiskScore || 0,
                mismatchScore: t.mismatchScore || 0,
                isCloakingDetected: !!t.isCloakingDetected,
                threatCategory: String(t.threatCategory || 'Normal'),
                categoryNormalized: normalizeCategory(t.threatCategory),
                evidence: Array.isArray(t.evidence) ? t.evidence : [],
                remediation: t.remediation || 'Aman: Tidak diperlukan tindakan mitigasi saat ini.',
                analyzedAt
            });
        }
    }

    // Daftar unik untuk filter
    const uniqueKeywords = Array.from(new Set(allThreats.map(t => t.keyword))).sort();
    const uniqueDomains = Array.from(new Set(allThreats.map(t => t.domain))).sort();

    const payload = JSON.stringify(allThreats);
    const kwOptions = uniqueKeywords.map(k => `<option value="${k}">${k}</option>`).join('');
    const domOptions = uniqueDomains.map(d => `<option value="${d}">${d}</option>`).join('');
    const generatedAt = new Date().toLocaleString('id-ID');

    const htmlContent = `<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Laporan Konsolidasi Ancaman Web Defacement</title>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <style>
        * { box-sizing: border-box; }
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f6f9; color: #2c3e50; margin: 0; padding: 24px; }
        .container { max-width: 1400px; margin: 0 auto; }
        .header { text-align: center; margin-bottom: 24px; }
        .header h1 { margin: 0 0 8px 0; color: #0d6efd; }
        .header p { margin: 0; color: #6c757d; font-size: 14px; }
        .filters { background: white; padding: 18px; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); margin-bottom: 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; align-items: end; }
        .filter-item { display: flex; flex-direction: column; }
        .filter-item label { font-size: 12px; font-weight: 600; color: #6c757d; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.3px; }
        .filter-item select, .filter-item input { padding: 9px 11px; border: 1px solid #ced4da; border-radius: 6px; font-size: 14px; background: white; transition: border-color 0.15s; }
        .filter-item select:focus, .filter-item input:focus { outline: none; border-color: #0d6efd; box-shadow: 0 0 0 3px rgba(13,110,253,0.15); }
        .btn-reset { padding: 9px 14px; background: #6c757d; color: white; border: none; border-radius: 6px; font-size: 14px; cursor: pointer; transition: background 0.15s; }
        .btn-reset:hover { background: #5a6268; }
        .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px; }
        .card { background: white; padding: 18px; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); text-align: center; }
        .card h3 { margin: 0 0 8px 0; color: #6c757d; font-size: 12px; text-transform: uppercase; letter-spacing: 0.4px; }
        .card .value { font-size: 30px; font-weight: 700; color: #0d6efd; }
        .card .value.danger { color: #dc3545; }
        .charts { display: grid; grid-template-columns: 1fr 2fr; gap: 20px; margin-bottom: 24px; }
        @media (max-width: 900px) { .charts { grid-template-columns: 1fr; } }
        .chart-container { background: white; padding: 18px; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
        .table-wrap { background: white; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); overflow: hidden; }
        .table-wrap .table-header { padding: 14px 18px; border-bottom: 1px solid #e9ecef; display: flex; justify-content: space-between; align-items: center; }
        .table-wrap .table-header h3 { margin: 0; color: #2c3e50; }
        .table-wrap .table-header .count { color: #6c757d; font-size: 13px; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 11px 14px; text-align: left; border-bottom: 1px solid #f1f3f5; font-size: 13px; vertical-align: top; }
        th { background-color: #f8f9fa; color: #495057; font-weight: 600; text-transform: uppercase; font-size: 11px; letter-spacing: 0.3px; position: sticky; top: 0; }
        tr:hover { background-color: #f8f9fa; }
        td a { color: #0d6efd; text-decoration: none; word-break: break-all; }
        td a:hover { text-decoration: underline; }
        .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; color: white; text-transform: uppercase; letter-spacing: 0.3px; }
        .bg-NORMAL { background-color: #198754; }
        .bg-CLOAKING { background-color: #dc3545; }
        .bg-DEFACEMENT { background-color: #fd7e14; }
        .bg-RSP_REDIRECT { background-color: #6f42c1; }
        .bg-SERP_SPAM { background-color: #ffc107; color: #212529; }
        .keyword-chip { display: inline-block; background: #e7f1ff; color: #0d6efd; padding: 2px 7px; border-radius: 10px; font-size: 11px; font-weight: 600; }
        .empty-state { padding: 60px 20px; text-align: center; color: #6c757d; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>Laporan Konsolidasi Ancaman Siber</h1>
            <p>Keyword: <strong>${uniqueKeywords.join(', ')}</strong> &middot; Dibuat: ${generatedAt}</p>
        </div>

        <div class="filters">
            <div class="filter-item">
                <label for="filterKeyword">Keyword</label>
                <select id="filterKeyword">
                    <option value="ALL">Semua Keyword</option>
                    ${kwOptions}
                </select>
            </div>
            <div class="filter-item">
                <label for="filterDomain">Domain</label>
                <select id="filterDomain">
                    <option value="ALL">Semua Domain</option>
                    ${domOptions}
                </select>
            </div>
            <div class="filter-item">
                <label for="filterCategory">Kategori Ancaman</label>
                <select id="filterCategory">
                    <option value="ALL">Semua Kategori</option>
                    <option value="CLOAKING">Cloaking</option>
                    <option value="DEFACEMENT">Web Defacement Ringan</option>
                    <option value="RSP_REDIRECT">RSP / Redirect</option>
                    <option value="SERP_SPAM">SERP Spam</option>
                    <option value="NORMAL">Normal</option>
                    <option value="NON_NORMAL">Hanya Terdampak (Non-Normal)</option>
                </select>
            </div>
            <div class="filter-item">
                <label for="filterSearch">Cari URL</label>
                <input id="filterSearch" type="text" placeholder="Kata kunci di URL..." />
            </div>
            <div class="filter-item">
                <label>&nbsp;</label>
                <button class="btn-reset" id="btnReset" type="button">Reset Filter</button>
            </div>
        </div>

        <div class="cards">
            <div class="card"><h3>Total URL Ditampilkan</h3><div class="value" id="statTotal">0</div></div>
            <div class="card"><h3>Situs Terdampak (Non-Normal)</h3><div class="value danger" id="statAffected">0</div></div>
            <div class="card"><h3>Avg Mismatch Score</h3><div class="value" id="statMismatch">0.00</div></div>
            <div class="card"><h3>Avg Lexical Risk</h3><div class="value" id="statLexical">0.00</div></div>
        </div>

        <div class="charts">
            <div class="chart-container"><canvas id="pieChart"></canvas></div>
            <div class="chart-container"><canvas id="barChart"></canvas></div>
        </div>

        <div class="table-wrap">
            <div class="table-header">
                <h3>Detail URL &amp; Saran Mitigasi</h3>
                <span class="count" id="tableCount">0 baris</span>
            </div>
            <div style="max-height: 600px; overflow-y: auto;">
                <table>
                    <thead>
                        <tr>
                            <th style="width:28%;">URL Target</th>
                            <th>Keyword</th>
                            <th>Kategori</th>
                            <th>Skor</th>
                            <th style="width:35%;">Actionable Insight</th>
                        </tr>
                    </thead>
                    <tbody id="threatTableBody"></tbody>
                </table>
            </div>
        </div>
    </div>

    <script>
        const ALL_THREATS = ${payload};

        const elKeyword = document.getElementById('filterKeyword');
        const elDomain = document.getElementById('filterDomain');
        const elCategory = document.getElementById('filterCategory');
        const elSearch = document.getElementById('filterSearch');
        const elReset = document.getElementById('btnReset');
        const elTableBody = document.getElementById('threatTableBody');
        const elTableCount = document.getElementById('tableCount');

        let pieChart, barChart;

        function escapeHtml(s) {
            return String(s == null ? '' : s)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        }

        function applyFilters() {
            const kw = elKeyword.value;
            const dom = elDomain.value;
            const cat = elCategory.value;
            const q = elSearch.value.trim().toLowerCase();

            const filtered = ALL_THREATS.filter(t => {
                if (kw !== 'ALL' && t.keyword !== kw) return false;
                if (dom !== 'ALL' && t.domain !== dom) return false;
                if (cat === 'NON_NORMAL') {
                    if (t.categoryNormalized === 'NORMAL') return false;
                } else if (cat !== 'ALL') {
                    if (t.categoryNormalized !== cat) return false;
                }
                if (q && t.url.toLowerCase().indexOf(q) === -1) return false;
                return true;
            });

            renderStats(filtered);
            renderCharts(filtered);
            renderTable(filtered);
        }

        function renderStats(rows) {
            const total = rows.length;
            const affected = rows.filter(r => r.categoryNormalized !== 'NORMAL').length;
            const avgMis = total > 0 ? (rows.reduce((s, r) => s + (r.mismatchScore || 0), 0) / total).toFixed(2) : '0.00';
            const avgLex = total > 0 ? (rows.reduce((s, r) => s + (r.lexicalRiskScore || 0), 0) / total).toFixed(2) : '0.00';
            document.getElementById('statTotal').textContent = total;
            document.getElementById('statAffected').textContent = affected;
            document.getElementById('statMismatch').textContent = avgMis;
            document.getElementById('statLexical').textContent = avgLex;
        }

        function renderCharts(rows) {
            const stats = { NORMAL: 0, DEFACEMENT: 0, CLOAKING: 0, RSP_REDIRECT: 0, SERP_SPAM: 0 };
            rows.forEach(r => { if (stats[r.categoryNormalized] !== undefined) stats[r.categoryNormalized]++; });

            if (pieChart) pieChart.destroy();
            pieChart = new Chart(document.getElementById('pieChart').getContext('2d'), {
                type: 'doughnut',
                data: {
                    labels: ['Normal', 'Defacement', 'Cloaking', 'RSP Redirect', 'SERP Spam'],
                    datasets: [{
                        data: [stats.NORMAL, stats.DEFACEMENT, stats.CLOAKING, stats.RSP_REDIRECT, stats.SERP_SPAM],
                        backgroundColor: ['#198754', '#fd7e14', '#dc3545', '#6f42c1', '#ffc107']
                    }]
                },
                options: { plugins: { title: { display: true, text: 'Distribusi Kategori Ancaman' }, legend: { position: 'bottom' } } }
            });

            const top = rows.slice(0, 15);
            if (barChart) barChart.destroy();
            barChart = new Chart(document.getElementById('barChart').getContext('2d'), {
                type: 'bar',
                data: {
                    labels: top.map(t => t.domain),
                    datasets: [
                        { label: 'Mismatch Score', data: top.map(t => t.mismatchScore), backgroundColor: '#0d6efd' },
                        { label: 'Lexical Risk Score', data: top.map(t => t.lexicalRiskScore), backgroundColor: '#dc3545' }
                    ]
                },
                options: { responsive: true, plugins: { title: { display: true, text: 'Perbandingan Skor Risiko (15 URL pertama)' } }, scales: { y: { beginAtZero: true, max: 1 } } }
            });
        }

        function renderTable(rows) {
            elTableCount.textContent = rows.length + ' baris';
            if (rows.length === 0) {
                elTableBody.innerHTML = '<tr><td colspan="5" class="empty-state">Tidak ada data yang cocok dengan filter saat ini.</td></tr>';
                return;
            }
            const html = rows.map(t => {
                const badgeClass = 'bg-' + t.categoryNormalized;
                return '<tr>'
                    + '<td><a href="' + escapeHtml(t.url) + '" target="_blank" rel="noopener">' + escapeHtml(t.url) + '</a></td>'
                    + '<td><span class="keyword-chip">' + escapeHtml(t.keyword) + '</span></td>'
                    + '<td><span class="badge ' + badgeClass + '">' + escapeHtml(t.threatCategory) + '</span></td>'
                    + '<td><small>Mismatch: <b>' + t.mismatchScore + '</b></small><br><small>Lexical: <b>' + t.lexicalRiskScore + '</b></small></td>'
                    + '<td style="font-size:12px; color:#495057; line-height:1.5;">' + escapeHtml(t.remediation) + '</td>'
                    + '</tr>';
            }).join('');
            elTableBody.innerHTML = html;
        }

        [elKeyword, elDomain, elCategory, elSearch].forEach(el => {
            el.addEventListener('change', applyFilters);
            el.addEventListener('input', applyFilters);
        });
        elReset.addEventListener('click', () => {
            elKeyword.value = 'ALL';
            elDomain.value = 'ALL';
            elCategory.value = 'ALL';
            elSearch.value = '';
            applyFilters();
        });

        applyFilters();
    </script>
</body>
</html>`;

    const outputPath = path.join(process.cwd(), 'Dashboard.html');
    fs.writeFileSync(outputPath, htmlContent);

    console.info(`\n✅ [SUKSES] Dashboard konsolidasi berhasil dibuat!`);
    console.info(`👉 Buka file ini di browser: ${outputPath}`);
    console.info(`📊 Total ${allThreats.length} URL dari ${uniqueKeywords.length} keyword & ${uniqueDomains.length} domain.\n`);

    return outputPath;
}
