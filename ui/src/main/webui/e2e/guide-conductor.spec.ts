/**
 * The user guide's walk through the app as a conductor ("Für Dirigentinnen und Dirigenten",
 * docs/user-guide/): checks each step and writes the guide's `conductor-*` screenshots.
 */
import { expect, test } from '@playwright/test';
import { signIn } from './support/dev-stack';
import { CONDUCTOR_LOGIN, DRAFT, ENSEMBLE, SETLIST, TRIAL, resetGuideData } from './support/guide-data';
import { DESKTOP, addPiece, button, pick, shot, t } from './support/guide-shots';

test.use(DESKTOP);
test.beforeAll(resetGuideData);

/** In the archive with a gap: no tuba part. */
const PIECE_WITH_GAP = 'Abendstimmung';
const PROGRAMME = ['Musterstädter Marsch', 'Am Dorfbrunnen', 'Sonnenschein-Polka'];

test('Dirigent: coverage, a programme of one\'s own, pieces to try out, a link', async ({ page }) => {
  await test.step('start page: next concert and what the archive lacks', async () => {
    await signIn(page, CONDUCTOR_LOGIN);
    await expect(page.getByTestId('home-next-concert')).toContainText(SETLIST);
    await expect(page.getByTestId('home-coverage').getByTestId('coverage-near')).toContainText(PIECE_WITH_GAP);
    // Uploads and the administration are the librarian's
    await expect(page.getByRole('link', { name: t('nav.uploads') })).toHaveCount(0);
    await page.getByTestId('home-coverage').scrollIntoViewIfNeeded();
    await page.getByTestId('coverage-near').scrollIntoViewIfNeeded();
    await shot(page, 'conductor-coverage');
  });

  await test.step('the archive: coverage per piece', async () => {
    await page.goto('/sheets');
    await expect(page.getByTestId('btn-new-sheet')).toHaveCount(0);
    await page.locator('app-page-header p-select').click();
    await page.getByRole('option', { name: ENSEMBLE }).click();
    const card = page.locator('[data-testid^="sheet-card-"]').filter({ hasText: PIECE_WITH_GAP });
    await expect(card.locator('.coverage-badge')).toBeVisible();
    await page.getByTestId('btn-toggle-filters').locator('button').click();
    await expect(page.getByTestId('filter-panel')).toBeVisible();
    await shot(page, 'conductor-sheets');
    await card.getByRole('button', { name: PIECE_WITH_GAP }).click();
    await page.getByRole('tab', { name: t('sheets.detail.tabs.coverage') }).click();
    await expect(page.locator('app-sheet-coverage-voices')).toContainText('Tuba');
    await expect(page.locator('app-sheet-coverage-voices')).toContainText(t('sheets.coverage.voices.none'));
  });

  await test.step('a piece to try out: one click on its page', async () => {
    await page.goto('/sheets');
    await page.locator('[data-testid^="sheet-card-"]').getByRole('button', { name: PIECE_WITH_GAP }).click();
    await page.locator('[data-testid^="add-to-trial-"]').locator('button').click();
    await expect(page.getByText(t('sheets.trial.added', { ensemble: ENSEMBLE }))).toBeVisible();
    await page.goto('/collections');
    await page.getByRole('link', { name: TRIAL }).click();
    await expect(page.locator('[data-testid^="collection-item-row-"]').filter({ hasText: PIECE_WITH_GAP })).toBeVisible();
  });

  await test.step('a programme: a draft only the conductor sees', async () => {
    await page.goto('/collections');
    await button(page, 'collections.new').click();
    await page.locator('#collection-name').fill(DRAFT);
    await pick(page, 'collection-type', t('collections.types.SETLIST'));
    await page.locator('#collection-start-time').pressSequentially('19:00');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await page.locator('#collection-changeover').fill('60');
    await pick(page, 'collection-visibility', t('collections.visibility.PRIVATE'));
    await pick(page, 'collection-ensemble', ENSEMBLE);
    await button(page, 'collections.save').click();
    await page.getByRole('link', { name: DRAFT }).click();
    await expect(page.getByTestId('collection-visibility')).toContainText(t('collections.visibility.PRIVATE'));
  });

  await test.step('its pieces and the interval: the running order', async () => {
    const items = page.locator('[data-testid^="collection-item-row-"]');
    await page.getByTestId('btn-add-sheet').locator('button').click();
    await page.locator('#create-another').check();
    for (const [i, title] of PROGRAMME.entries()) {
      await addPiece(page, title);
      await expect(items).toHaveCount(i + 1);
    }
    await page.getByTestId('btn-cancel-add-sheet').locator('button').click();
    await page.getByTestId('btn-add-interval').locator('button').click();
    await page.getByTestId('btn-save-add-text-block').locator('button').click();
    await expect(items).toHaveCount(PROGRAMME.length + 1);
    await expect(page.getByTestId('running-order')).toContainText('19:00');
    await shot(page, 'conductor-programme');
  });

  await test.step('the AI assistant: a goal in one\'s own words (not sent here)', async () => {
    await page.getByTestId('btn-ai-assistant').locator('button').click();
    await expect(page.getByTestId('input-assistant-goal')).toBeVisible();
    await expect(page.getByTestId('btn-request-suggestions').locator('button')).toBeDisabled();
    await page.getByTestId('btn-close-assistant').locator('button').click();
  });

  await test.step('the conductor releases it, and withdraws the release', async () => {
    await page.getByTestId('collection-release').locator('button').click();
    await button(page.getByRole('alertdialog'), 'collections.release.action').click();
    await expect(page.getByTestId('collection-visibility')).toContainText(t('collections.release.badge', { ensemble: ENSEMBLE }));
    await page.getByTestId('collection-withdraw').locator('button').click();
    await page.getByRole('alertdialog').getByRole('button').last().click();
    await expect(page.getByTestId('collection-visibility')).toContainText(t('collections.visibility.ADMINS_ONLY'));
  });

  await test.step('a link to it, only for one instrument', async () => {
    await button(page, 'shares.tooltip').click();
    await page.locator('p-multiselect').click();
    await expect(page.getByRole('option').filter({ hasText: 'Tenorhorn' })).toBeVisible();
    await page.keyboard.press('Escape');
  });

  await test.step('several pieces at once, from the archive into the programme', async () => {
    await page.goto('/sheets');
    for (const title of [PIECE_WITH_GAP, PROGRAMME[0]]) {
      // The first one stays chosen while the second one is searched for
      await page.getByTestId('input-search').fill(title);
      await page.locator('[data-testid^="sheet-card-"]').filter({ hasText: title }).getByRole('checkbox').click();
    }
    await page.getByTestId('btn-add-selection').locator('button').click();
    await page.locator('[data-testid^="collection-search-row-"]').filter({ hasText: DRAFT }).click();
    await page.getByTestId('btn-save-add-selection').locator('button').click();
    await expect(page.getByText(t('sheets.selection.added', { count: 1, name: DRAFT }))).toBeVisible();
    await expect(page.getByText(t('sheets.selection.alreadyThere', { count: 1 }))).toBeVisible();
  });
});
