import { Schema, model, Document } from 'mongoose';

export interface IWebPage extends Document {
  url: string;
  title: string;
  description: string;
  h1: string[];
  htmlNormal: string;
  htmlGooglebot: string;
  isCloakingDetected: boolean;
  mismatchScore: number;
  createdAt: Date;
  updatedAt: Date;
}

const webPageSchema = new Schema<IWebPage>(
  {
    // Pastikan URL bersih dari spasi tidak sengaja
    url: { type: String, required: true, unique: true, trim: true },
    
    // Beri default string kosong agar NLP tidak error saat tag tidak ditemukan
    title: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    
    // Pastikan array selalu diinisialisasi meskipun kosong
    h1: { type: [String], default: [] },
    
    // Menyimpan full DOM memakan memori, tapi ini esensial untuk analisis Cloaking (Bab 3.5.3)
    htmlNormal: { type: String, default: '' },
    htmlGooglebot: { type: String, default: '' },
    
    isCloakingDetected: { type: Boolean, default: false },
    mismatchScore: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export const WebPage = model<IWebPage>('WebPage', webPageSchema);