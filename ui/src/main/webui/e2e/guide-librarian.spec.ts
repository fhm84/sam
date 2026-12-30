/**
 * The user guide's walk through the app as the music librarian ("Für den Notenwart",
 * docs/user-guide/): checks each step and writes the guide's `librarian-*` screenshots.
 */
import { expect, test } from '@playwright/test';
import { signIn } from './support/dev-stack';
import { ENSEMBLE, NEW_PIECE, NEW_SETLIST, SCANS, SETLIST, SUBSTITUTE, UPLOADS, pdf, resetGuideData } from './support/guide-data';
import { DESKTOP, addPiece, button, pick, shot, t } from './support/guide-shots';

test.use(DESKTOP);
test.beforeAll(resetGuideData);

const file = (name: string) => ({ name, mimeType: 'application/pdf', buffer: pdf(name.replace('.pdf', '')) });

const NEXT_YEAR = new Date().getFullYear() + 1;

test('Notenwart: a piece with its parts and scans, a setlist, a member, a link', async ({ page }) => {
  await test.step('start page: next concert, the inbox, and the coverage in its own tab', async () => {
    await signIn(page, 'librarian1');
    await expect(page.getByTestId('home-next-concert')).toContainText(SETLIST);
    await expect(page.getByTestId('inbox-stats')).toBeVisible();
    await expect(page.getByTestId('inbox-activity')).toContainText(ENSEMBLE);
    await page.getByTestId('inbox-activity').scrollIntoViewIfNeeded();
    await shot(page, 'librarian-home');
    await page.getByRole('tab', { name: t('home.tabs.ensemble') }).click();
    await expect(page.getByTestId('home-coverage').getByTestId('coverage-gaps')).toContainText('Tuba');
  });

  await test.step('a new piece: title, composer, genre', async () => {
    await page.goto('/sheets');
    await page.getByTestId('btn-new-sheet').locator('button').click();
    await page.locator('#sheet-title').fill(NEW_PIECE);
    await page.locator('#sheet-composer').fill('Hans Bei');
    await page.getByRole('option', { name: 'Hans Beispiel' }).click();
    await pick(page, 'sheet-genre', t('sheets.genres.POLKA'));
    await shot(page, 'librarian-new-piece');
    await button(page, 'sheets.save').first().click();
    await expect(page.getByRole('heading', { name: NEW_PIECE })).toBeVisible();
  });

  await test.step('its parts: taken over from what the archive usually has', async () => {
    const parts = page.getByTestId('take-over-part');
    await expect(parts.first()).toBeVisible();
    await expect(page.getByTestId('btn-take-over').locator('button')).toBeEnabled();
    await page.getByTestId('take-over-source').scrollIntoViewIfNeeded();
    await shot(page, 'librarian-take-over-parts');
    await page.getByTestId('btn-take-over').locator('button').click();
    await expect(page.getByTestId('scan-zone')).toBeVisible();
  });

  await test.step('its scans: dropped at once, SAM suggests the part from the file name', async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('scan-zone').click()]);
    await chooser.setFiles(SCANS.map(file));
    const dialog = page.getByTestId('dialog-bulk-assign');
    await expect(dialog.getByTestId('bulk-row')).toHaveCount(SCANS.length);
    await expect(dialog.getByTestId('bulk-note').first()).toBeVisible();
    await shot(page, 'librarian-assign-scans');
    await dialog.getByTestId('btn-bulk-assign').locator('button').click();
    await expect(page.getByTestId('part-files-status')).toContainText(String(SCANS.length));
    await page.getByTestId('part-files-status').scrollIntoViewIfNeeded();
    await shot(page, 'librarian-parts-with-files');
  });

  await test.step('uploads: files for later, assigned to a piece', async () => {
    await page.goto('/uploads');
    await page.locator('p-fileupload input[type=file]').first().setInputFiles(UPLOADS.map(file));
    for (const name of UPLOADS) await expect(page.getByRole('cell', { name, exact: true })).toBeVisible();
    for (const name of UPLOADS.slice(0, 2)) {
      await page.getByRole('row').filter({ hasText: name }).getByRole('checkbox').check();
    }
    await expect(page.getByTestId('uploads-selection')).toBeVisible();
    await shot(page, 'librarian-uploads');
    await page.getByTestId('btn-assign-selection').locator('button').click();
    await page.getByTestId('input-search-target-sheet').fill(NEW_PIECE);
    await page.locator('[data-testid^="target-sheet-row-"]').filter({ hasText: NEW_PIECE }).click();
    const dialog = page.getByTestId('dialog-bulk-assign');
    await expect(dialog.getByTestId('bulk-incomplete')).toHaveCount(0);
    await dialog.getByTestId('btn-bulk-assign').locator('button').click();
    await expect(page.getByRole('cell', { name: UPLOADS[0], exact: true })).toHaveCount(0);
    // The one that says nothing stays until someone assigns it
    await expect(page.getByRole('cell', { name: UPLOADS[2], exact: true })).toBeVisible();
  });

  await test.step('a setlist: not released at first', async () => {
    await page.goto('/collections');
    await button(page, 'collections.new').click();
    await page.locator('#collection-name').fill(NEW_SETLIST);
    await pick(page, 'collection-type', t('collections.types.SETLIST'));
    await page.locator('#collection-date').pressSequentially(`18.07.${NEXT_YEAR}`);
    await page.keyboard.press('Escape');
    await page.locator('#collection-venue').fill('Festplatz Musterstadt');
    await pick(page, 'collection-ensemble', ENSEMBLE);
    await expect(page.locator('#collection-visibility')).toContainText(t('collections.visibility.ADMINS_ONLY'));
    await shot(page, 'librarian-new-setlist');
    await button(page, 'collections.save').click();
    await page.getByText(NEW_SETLIST, { exact: true }).first().click();
    await expect(page.getByTestId('collection-visibility')).toContainText(t('collections.visibility.ADMINS_ONLY'));
  });

  await test.step('its pieces, then the release to the ensemble', async () => {
    await page.getByTestId('btn-add-sheet').locator('button').click();
    await addPiece(page, NEW_PIECE);
    await expect(page.locator('[data-testid^="collection-item-row-"]')).toHaveCount(1);
    // The question counts the pieces as they were when the page was opened
    await page.reload();
    await page.getByTestId('collection-release').locator('button').click();
    await expect(page.getByRole('alertdialog')).toContainText(ENSEMBLE);
    await shot(page, 'librarian-release');
    await button(page.getByRole('alertdialog'), 'collections.release.action').click();
    await expect(page.getByTestId('collection-visibility')).toContainText(t('collections.release.badge', { ensemble: ENSEMBLE }));
    await expect(page.getByTestId('collection-withdraw')).toBeVisible();
  });

  await test.step('a link for someone without a login, only for their instrument', async () => {
    await button(page, 'shares.tooltip').click();
    await page.locator('p-multiselect').click();
    await page.getByRole('option').filter({ hasText: 'Tenorhorn' }).click();
    await page.keyboard.press('Escape');
    const dialog = page.getByRole('dialog').filter({ hasText: t('shares.dialog.instruments.hint') });
    await expect(dialog).toContainText('Tenorhorn');
    await shot(page, 'librarian-share');
    await button(page, 'shares.dialog.createLink').click();
    await expect(page.getByText(t('shares.dialog.linkReady'))).toBeVisible();
    await page.goto('/shares');
    await expect(page.getByRole('row').filter({ hasText: NEW_SETLIST })).toContainText(t('shares.page.status.active'));
    // Revoked, so the run leaves no link behind that works
    await page.getByRole('row').filter({ hasText: NEW_SETLIST }).getByRole('button', { name: t('shares.page.revoke') }).click();
    await page.getByRole('alertdialog').getByRole('button').last().click();
    await expect(page.getByRole('row').filter({ hasText: NEW_SETLIST })).toContainText(t('shares.page.status.revoked'));
  });

  await test.step('a substitute: member and seat in one go, until the concert', async () => {
    await page.goto('/admin/ensembles');
    await page.getByText(ENSEMBLE, { exact: true }).first().click();
    await button(page, 'ensembles.members.new').click();
    await page.getByPlaceholder(t('ensembles.members.form.memberPlaceholder')).fill(SUBSTITUTE);
    await button(page, 'ensembles.members.member.createWithName', { name: SUBSTITUTE }).click();
    await pick(page, 'add-voice', 'Klarinette');
    await pick(page, 'add-role', t('ensembles.members.role.SUBSTITUTE'));
    const save = button(page.getByRole('dialog'), 'common.save');
    // Without an instrument a substitute would see nothing: SAM insists on one
    await expect(save).toBeDisabled();
    await page.locator('#add-instrument').click();
    await page.getByRole('option').filter({ hasText: 'Klarinette' }).click();
    await page.locator('#add-active-until').pressSequentially(`31.07.${NEXT_YEAR}`);
    await page.keyboard.press('Tab');
    await shot(page, 'librarian-substitute');
    await save.click();
    const seat = page.getByRole('row').filter({ hasText: SUBSTITUTE });
    await expect(seat).toContainText(t('ensembles.members.role.SUBSTITUTE'));
    await expect(seat).toContainText(String(NEXT_YEAR));
  });
});
