export const normalizeUrl = (url: string): string => {
  try {
    const parsed = new URL(url);

    parsed.hash = '';
    parsed.search = '';

    return parsed.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
};