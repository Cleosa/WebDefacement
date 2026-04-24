import { Schema, model, Document } from 'mongoose';

export interface ISerpResult extends Document {
  keyword: string;
  url: string;
  title: string;
  snippet: string;
  position: number;
  domain: string;
  createdAt: Date;
  updatedAt: Date;
}

const serpResultSchema = new Schema<ISerpResult>(
  {
    keyword: { type: String, required: true, index: true, trim: true },
    url: { type: String, required: true, trim: true },
    
    // [PERBAIKAN] Tambahkan trim dan default value. 
    // Ini sangat krusial agar library NLP 'natural' di analyzer tidak crash jika menerima null/undefined.
    title: { type: String, default: '', trim: true },
    snippet: { type: String, default: '', trim: true },
    
    // [PERBAIKAN] Pastikan position selalu angka positif (karena tidak ada ranking minus/nol)
    position: { type: Number, required: true, min: 1 },
    
    domain: { type: String, index: true, trim: true }
  },
  { timestamps: true }
);

/**
 * Unique constraint agar tidak duplikat
 * 1 keyword hanya boleh punya 1 URL unik di database
 */
serpResultSchema.index({ keyword: 1, url: 1 }, { unique: true });

export const SerpResult = model<ISerpResult>('SerpResult', serpResultSchema);