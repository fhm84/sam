/** Takes the user guide's screenshots: `docs/user-guide/<lang>/images/<name>.png`. */
import { Locator, Page, expect } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const lang = process.env['GUIDE_LANG'] ?? 'de';
const images = path.resolve(__dirname, '../../../../../../docs/user-guide', lang, 'images');

const texts = JSON.parse(readFileSync(path.resolve(__dirname, `../../public/i18n/${lang}.json`), 'utf8'));

/** The app's own text for a key, so a walk finds buttons and fields in both languages. */
export function t(key: string, params: Record<string, string | number> = {}): string {
  const text = key.split('.').reduce((node, part) => node?.[part], texts) as string | undefined;
  if (!text) throw new Error(`No text for ${key} in ${lang}.json`);
  return text.replace(/\{(\w+)\}/g, (_, name) => String(params[name]));
}

/** The button with this text; an icon before it is part of the accessible name, so only its end has to match. */
export function button(scope: Page | Locator, key: string, params?: Record<string, string | number>): Locator {
  const text = t(key, params).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return scope.getByRole('button', { name: new RegExp(`(^|\\s)${text}$`) });
}

/** A day as the app's date fields read it in this language: 31.07.2028 or 31/07/2028. */
export function typedDate(day: string, month: string, year: number): string {
  return t('optimus.dateFormat').replace('dd', day).replace('mm', month).replace('yy', String(year));
}

/** Picks an entry of the select with this input id, which opens its list over the page. */
export async function pick(page: Page, inputId: string, option: string): Promise<void> {
  await page.locator(`#${inputId}`).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** Looks the piece up in the open "add piece" dialog and adds it, once the search has answered. */
export async function addPiece(page: Page, title: string): Promise<void> {
  const found = page.waitForResponse((res) => new URL(res.url()).searchParams.get('q') === title);
  await page.getByTestId('input-search-sheet').fill(title);
  await found;
  const hit = page.locator('[data-testid^="sheet-search-row-"]').filter({ hasText: title });
  await expect(async () => {
    await hit.click();
    await expect(page.getByTestId('btn-save-add-sheet').locator('button')).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await page.getByTestId('btn-save-add-sheet').locator('button').click();
}

/** The librarian and the conductor plan at a computer; the musicians' guide keeps the phone. */
export const DESKTOP = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1.5,
  isMobile: false,
  hasTouch: false,
};

/** The screen as it is (the app scrolls inside its layout, so a full-page shot would show no more). */
export async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(images, { recursive: true });
  // No tooltip from where the last tap was; fonts, images and transitions settled. The browser's
  // PDF view may keep the network from ever going idle, so the wait for that ends after a while.
  await page.mouse.move(0, 0);
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
  await page.waitForTimeout(800);
  await page.screenshot({
    path: path.join(images, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
    // Messages such as "saved" cover a corner for some seconds
    style: 'p-toast { display: none }',
  });
}
