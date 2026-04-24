export const randomDelay = async (min: number, max: number) => {
  const delay = Math.random() * (max - min) + min;
  return new Promise(res => setTimeout(res, delay));
};