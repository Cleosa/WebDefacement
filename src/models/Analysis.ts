import { Schema, model, Document } from 'mongoose';

// 1. Enum Kategori Ancaman (Sangat bagus untuk mencegah typo!)
export enum ThreatCategory {
  NORMAL = 'Normal',
  CLOAKING = 'Cloaking',
  SERP_SPAM = 'SERP Spam',
  RSP_REDIRECT = 'RSP/Redirect',
  DEFACEMENT = 'Web Defacement Ringan',
}

// 2. Interface TypeScript
export interface IThreatResult {
  url: string;
  lexicalRiskScore: number;
  mismatchScore: number;
  isCloakingDetected: boolean;
  threatCategory: ThreatCategory;
  evidence: string[];
  // 👇 [FITUR BARU] Tambahkan properti remediation di sini
  remediation?: string; 
}

export interface IAnalysis extends Document {
  keyword: string;
  analyzedUrlCount: number;
  threatResults: IThreatResult[];
  analyzedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

// 3. Schema Array (Sub-Document)
const threatResultSchema = new Schema<IThreatResult>({
  url: { type: String, required: true },
  lexicalRiskScore: { type: Number, default: 0 },
  mismatchScore: { type: Number, default: 0 },
  isCloakingDetected: { type: Boolean, default: false },
  threatCategory: {
    type: String,
    enum: Object.values(ThreatCategory), 
    default: ThreatCategory.NORMAL
  },
  evidence: [{ type: String }],
  // 👇 [FITUR BARU] Mendaftarkan field remediation ke Mongoose
  remediation: { type: String, required: false }
}, { _id: false }); // _id: false menghemat memori DB

// 4. Schema Utama
const analysisSchema = new Schema({
  keyword: { type: String, required: true },
  analyzedUrlCount: { type: Number, default: 0 }, // Ditambahkan agar sesuai dengan Interface
  analyzedAt: { type: Date, default: Date.now },
  // 👇 [PERBAIKAN] Langsung panggil threatResultSchema yang sudah kita buat di atas
  threatResults: [threatResultSchema] 
}, { timestamps: true }); // Mengaktifkan createdAt dan updatedAt otomatis

// Indexing agar query pencarian report per keyword lebih cepat
// (Ini aman karena bukan unique index URL seperti kasus sebelumnya)
analysisSchema.index({ keyword: 1 });

export const Analysis = model<IAnalysis>('Analysis', analysisSchema);