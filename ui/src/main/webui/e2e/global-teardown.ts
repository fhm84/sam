import { SamApi } from './support/dev-stack';
import { removeGuideData } from './support/guide-data';

/** Removes the example data again, unless GUIDE_KEEP_DATA=1 keeps it for a look around. */
export default async function globalTeardown(): Promise<void> {
  const token = process.env['SAM_E2E_ADMIN_TOKEN'];
  if (!token || process.env['GUIDE_KEEP_DATA'] === '1') return;
  const api = await SamApi.create(token);
  try {
    await removeGuideData(api);
  } finally {
    await api.dispose();
  }
}
