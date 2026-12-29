/**
 * The user guide's walk through the app as a musician ("Erste Schritte", docs/user-guide/): checks
 * each step and writes the guide's screenshots to docs/user-guide/<lang>/images/.
 */
import { Download, Page, expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { forgetPocketIdLocale, loginCodeButton, loginLink, staySignedIn, submitLoginCode } from './support/dev-stack';
import { LOCATION, SETLIST } from './support/guide-data';

const lang = process.env['GUIDE_LANG'] ?? 'de';
const images = path.resolve(__dirname, '../../../../../docs/user-guide', lang, 'images');

/** The piece the guide opens: three Tenorhorn parts of its own, two clarinet parts that aren't. */
const PIECE = 'Frühlingserwachen';

/** The screen as it is (the app scrolls inside its layout, so a full-page shot would show no more). */
async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(images, { recursive: true });
  // No tooltip from where the last tap was; fonts, images and transitions settled
  await page.mouse.move(0, 0);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(images, `${name}.png`), animations: 'disabled', caret: 'hide' });
}

async function download(page: Page, start: () => Promise<void>): Promise<Download> {
  const [file] = await Promise.all([page.waitForEvent('download'), start()]);
  return file;
}

test('Erste Schritte: a musician signs in, finds their parts and downloads them', async ({ page, browser }) => {
  await test.step('first login: the login link opens the code page, filled in', async () => {
    await forgetPocketIdLocale('musician1');
    await page.goto(await loginLink('musician1'));
    await expect(loginCodeButton(page)).toBeVisible();
    await expect(page.getByRole('textbox')).not.toHaveValue('');
    await shot(page, 'login-code');
  });

  await test.step('first login: "Sign in" asks whether to stay signed in', async () => {
    await submitLoginCode(page);
    await shot(page, 'stay-signed-in');
  });

  await test.step('first login: then it offers to set up a passkey', async () => {
    await staySignedIn(page);
    await expect(page.getByRole('button', { name: /passkey/i }).first()).toBeVisible();
    await shot(page, 'passkey-setup');
  });

  await test.step('later logins: the app sends a signed-out visitor to the sign-in page', async () => {
    const { viewport, deviceScaleFactor, isMobile, hasTouch, locale, baseURL } = test.info().project.use;
    const signedOut = await browser.newContext({ viewport, deviceScaleFactor, isMobile, hasTouch, locale, baseURL });
    try {
      const login = await signedOut.newPage();
      await login.goto('/');
      await login.waitForURL((url) => !url.toString().startsWith(baseURL!), { timeout: 60_000 });
      await expect(login.getByRole('button').first()).toBeVisible();
      await shot(login, 'sign-in');
    } finally {
      await signedOut.close();
    }
  });

  await test.step('start page: the next concert with one\'s own parts, then "for you" with the pieces to try out', async () => {
    const access = page.waitForResponse((res) => res.url().endsWith('/api/me/access'));
    await page.goto('/');
    expect(
      (await (await access).json()).wholeArchive,
      'musician1 reads only what is released: start the server with SAM_ACCESS_RELEASED_ONLY=true',
    ).toBe(false);
    await expect(page.getByTestId('home-for-you')).toBeVisible();
    const concert = page.getByTestId('home-next-concert');
    await expect(concert).toContainText(SETLIST);
    await expect(concert).toContainText('Stadthalle Musterstadt');
    const programme = concert.getByTestId('next-concert-programme').getByRole('listitem');
    // The first five of seven entries; the rest on a tap
    await expect(programme).toHaveCount(5);
    await expect(programme.filter({ hasText: PIECE }).getByRole('button').filter({ hasText: 'Tenorhorn' })).toHaveCount(3);
    // The concert is on top, so it isn't listed again
    await expect(page.getByTestId('home-collection')).toHaveCount(0);
    await shot(page, 'home');
    await concert.getByTestId('next-concert-show-all').click();
    await expect(programme).toHaveCount(7);
  });

  await test.step('a collection: own parts as a ZIP, or as one PDF', async () => {
    await page.getByTestId('next-concert-open').click();
    const myParts = page.getByTestId('btn-download-my-parts');
    await expect(myParts).toBeVisible();
    // A musician gets their own parts only, not the export of every part
    await expect(page.getByTestId('btn-export-collection')).toHaveCount(0);

    const zip = await download(page, () => myParts.locator('button').first().click());
    expect(zip.suggestedFilename()).toMatch(/\.zip$/);

    await myParts.locator('button').last().click();
    const asPdf = page.getByRole('menuitem').filter({ hasText: 'PDF' });
    await expect(asPdf).toBeVisible();
    await shot(page, 'collection-download');
    const merged = await download(page, () => asPdf.click());
    expect(merged.suggestedFilename()).toMatch(/\.pdf$/);

    // Or a single part, from its piece in the programme
    const row = page.locator('tbody tr').filter({ hasText: PIECE });
    const part = row.getByRole('button').filter({ hasText: /Tenorhorn.* 1\./ });
    const single = await download(page, () => part.click());
    expect(single.suggestedFilename()).toMatch(/Tenorhorn.* 1\.pdf$/);

    // The eye beside it only shows the part
    await row.locator('[data-testid^="btn-part-preview-"]').first().click();
    const preview = page.getByRole('dialog');
    await expect(preview.getByTestId('document-preview').locator('iframe, a')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
  });

  await test.step('a piece: only one\'s own parts from the start', async () => {
    await page.getByRole('link', { name: PIECE }).first().click();
    const onlyMine = page.getByTestId('btn-only-my-parts-full');
    await expect(onlyMine).toBeVisible();
    await expect(page.locator('tr.part-own')).toHaveCount(3);
    await expect(page.locator('tbody tr').filter({ hasText: 'Klarinette' })).toHaveCount(0);
    // The parts section at the top of the screen, its heading just in view
    await onlyMine.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -120));
    await shot(page, 'piece-my-parts');

    await onlyMine.click();
    await expect(page.locator('tbody tr').filter({ hasText: 'Klarinette' })).toHaveCount(2);
  });

  await test.step('"Meine Stimmen": every piece with a part of one\'s own, parts in order', async () => {
    await page.goto('/my-parts');
    const row = page.locator('tbody tr').filter({ hasText: PIECE });
    await expect(row).toBeVisible();
    await expect(row.getByRole('button').filter({ hasText: 'Tenorhorn' })).toHaveText([/1\.$/, /2\.$/, /3\.$/]);
    // Where to find the printed parts
    await expect(row.locator('[data-testid^="part-location-"]')).toContainText([LOCATION, LOCATION, LOCATION]);
  });

  await test.step('the user menu: own data, activity, settings, signing out', async () => {
    await page.goto('/');
    await expect(page.getByTestId('home-for-you')).toBeVisible();
    await page.getByTestId('btn-user-menu').click();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await shot(page, 'user-menu');
  });
});
