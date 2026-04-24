export const retry = async <T>(
  fn: () => Promise<T>,
  attempts = 3
): Promise<T> => {
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      console.error(`Retry ke-${i + 1} gagal`);
      if (i === attempts - 1) throw error;
    }
  }

  throw new Error('Retry gagal total');
};