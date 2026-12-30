import { FullConfig, chromium } from '@playwright/test';
import { accessToken } from './support/dev-stack';

/**
 * Signs in as the dev admin, once per run: with this token each walk creates its example data
 * (`resetGuideData`) and the teardown, which runs in this process too, removes it.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const browser = await chromium.launch({ channel: config.projects[0].use.channel });
  try {
    process.env['SAM_E2E_ADMIN_TOKEN'] = await accessToken(browser, 'admin1');
  } finally {
    await browser.close();
  }
}
