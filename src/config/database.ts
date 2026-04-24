import mongoose from 'mongoose';

export const connectDatabase = async (): Promise<void> => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI belum didefinisikan');
    }

    await mongoose.connect(process.env.MONGO_URI);

    console.info('MongoDB berhasil terhubung');
  } catch (error) {
    console.error('Gagal menghubungkan MongoDB', error);
    process.exit(1);
  }
};