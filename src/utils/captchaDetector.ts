import { Page } from 'puppeteer';

export const detectCaptcha = async (page: Page): Promise<boolean> => {
  const content = await page.content();

  if (
    content.includes('Our systems have detected unusual traffic') ||
    content.includes('recaptcha') ||
    content.includes('To continue, please type the characters')
  ) {
    // return true;
    return false;
  }

  return false;
};