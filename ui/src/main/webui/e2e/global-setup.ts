import { FullConfig, chromium } from '@playwright/test';
import { SamApi, accessToken } from './support/dev-stack';
import { createGuideData, removeGuideData } from './support/guide-data';

/** Replaces the guide's example data with a fresh copy, as the dev admin. */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const browser = await chromium.launch({ channel: config.projects[0].use.channel });
  try {
    const token = await accessToken(browser, 'admin1');
    // For the teardown, which runs in this process too
    process.env['SAM_E2E_ADMIN_TOKEN'] = token;
    const api = await SamApi.create(token);
    try {
      await removeGuideData(api);
      await createGuideData(api);
    } finally {
      await api.dispose();
    }
  } finally {
    await browser.close();
  }
}
