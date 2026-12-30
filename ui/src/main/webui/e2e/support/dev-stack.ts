/**
 * Access to the local dev stack (`docker compose up -d`, `quarkus:dev`, `ng serve`): one-time
 * login links from the dev Pocket ID, a SAM access token, and a small client for SAM's API.
 * Dev only: the Pocket ID API key is the dev seed's static key.
 */
import { APIRequestContext, Browser, Locator, Page, expect, request } from '@playwright/test';

export const APP_URL = process.env['SAM_APP_URL'] ?? 'http://localhost:4200';
const API_URL = process.env['SAM_API_URL'] ?? 'http://localhost:8080/api';
const POCKET_ID_URL = process.env['POCKET_ID_URL'] ?? 'http://localhost:1411';
const POCKET_ID_API_KEY = process.env['POCKET_ID_API_KEY'] ?? 'sam-dev-static-api-key';

interface PocketIdUser {
  id: string;
  username: string;
}

/** The dev Pocket ID user with this username (`admin1`, `librarian1`, `musician1`). */
export async function pocketIdUser(username: string): Promise<PocketIdUser> {
  const api = await request.newContext({ extraHTTPHeaders: { 'X-API-KEY': POCKET_ID_API_KEY } });
  try {
    const res = await api.get(`${POCKET_ID_URL}/api/admin/users`, { params: { search: username } });
    expect(res.ok(), `Pocket ID at ${POCKET_ID_URL} (docker compose up -d)`).toBe(true);
    const user = ((await res.json()).data as PocketIdUser[]).find((u) => u.username === username);
    expect(user, `Pocket ID user ${username} (seeded by docker compose)`).toBeTruthy();
    return user!;
  } finally {
    await api.dispose();
  }
}

/** Adds a user to the dev Pocket ID who is a member without a SAM role (`sam-member`). */
export async function createPocketIdUser(username: string, firstName: string): Promise<PocketIdUser> {
  const api = await request.newContext({ extraHTTPHeaders: { 'X-API-KEY': POCKET_ID_API_KEY } });
  try {
    const groups = await api.get(`${POCKET_ID_URL}/api/admin/user-groups`, { params: { search: 'sam-member' } });
    const member = ((await groups.json()).data as { id: string; name: string }[]).find((g) => g.name === 'sam-member');
    expect(member, 'Pocket ID group sam-member (seeded by docker compose)').toBeTruthy();
    const res = await api.post(`${POCKET_ID_URL}/api/admin/users`, {
      data: {
        username,
        email: `${username}@sam.local`,
        firstName,
        lastName: 'One',
        emailVerified: true,
        isAdmin: false,
        userGroupIds: [member!.id],
      },
    });
    expect(res.ok(), `creating ${username} in Pocket ID`).toBe(true);
    return (await res.json()) as PocketIdUser;
  } finally {
    await api.dispose();
  }
}

/** Removes a user `createPocketIdUser` added; nothing happens when there is none. */
export async function deletePocketIdUser(username: string): Promise<void> {
  const api = await request.newContext({ extraHTTPHeaders: { 'X-API-KEY': POCKET_ID_API_KEY } });
  try {
    const found = await api.get(`${POCKET_ID_URL}/api/admin/users`, { params: { search: username } });
    expect(found.ok(), `Pocket ID at ${POCKET_ID_URL} (docker compose up -d)`).toBe(true);
    const user = ((await found.json()).data as PocketIdUser[]).find((u) => u.username === username);
    if (!user) return;
    const res = await api.delete(`${POCKET_ID_URL}/api/admin/users/${user.id}`);
    expect(res.ok(), `deleting ${username} in Pocket ID`).toBe(true);
  } finally {
    await api.dispose();
  }
}

/**
 * Forgets the language Pocket ID saved for the user (since v3, at sign-in), so its pages follow the
 * browser again, as for a new member: otherwise a German run leaves the English one half German.
 */
export async function forgetPocketIdLocale(username: string): Promise<void> {
  const user = await pocketIdUser(username);
  const api = await request.newContext({ extraHTTPHeaders: { 'X-API-KEY': POCKET_ID_API_KEY } });
  try {
    const res = await api.patch(`${POCKET_ID_URL}/api/admin/users/${user.id}`, { data: { locale: null } });
    expect(res.ok(), `resetting ${username}'s language in Pocket ID`).toBe(true);
  } finally {
    await api.dispose();
  }
}

/** A one-time login link for the user, as an admin would send it (what `login-link` prints). */
export async function loginLink(username: string): Promise<string> {
  const user = await pocketIdUser(username);
  const api = await request.newContext({ extraHTTPHeaders: { 'X-API-KEY': POCKET_ID_API_KEY } });
  try {
    const res = await api.post(`${POCKET_ID_URL}/api/admin/users/${user.id}/one-time-access-token`, {
      // As the dev seed's links: valid for an hour (the mailed ones: 15 minutes)
      data: { ttl: '1h' },
    });
    expect(res.ok(), 'one-time access token').toBe(true);
    return `${POCKET_ID_URL}/lc/${(await res.json()).token}`;
  } finally {
    await api.dispose();
  }
}

/** Pocket ID's "enter code" page, which a login link opens with the code filled in (since v3). */
export function loginCodeButton(page: Page): Locator {
  return page.getByRole('button', { name: /^(Anmelden|Sign in)$/ });
}

/** Pocket ID's "stay signed in?" question after the code (since v3; not asked again once answered). */
export function staySignedInButton(page: Page): Locator {
  return page.getByRole('button', { name: /^(Angemeldet bleiben|Stay signed in)$/ });
}

/** Taps "Sign in" on the code page a login link opened; the "stay signed in?" question stays open. */
export async function submitLoginCode(page: Page): Promise<void> {
  await loginCodeButton(page).click();
  await expect(staySignedInButton(page)).toBeVisible({ timeout: 30_000 });
}

/** Answers "stay signed in" and waits until Pocket ID leaves its sign-in pages. */
export async function staySignedIn(page: Page): Promise<void> {
  await staySignedInButton(page).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login') && !url.pathname.startsWith('/lc/'), {
    timeout: 30_000,
  });
}

/**
 * Signs the user in to the app in this page, as after opening the login link: Pocket ID signs in
 * with the link's code, then the app's OIDC login runs; Pocket ID's "sign in to SAM?" step is
 * confirmed when it comes up. Ends on the app.
 */
export async function signIn(page: Page, username: string): Promise<void> {
  await page.goto(await loginLink(username));
  await submitLoginCode(page);
  await staySignedIn(page);
  await page.goto(APP_URL);
  // The app sends the browser to Pocket ID and back; the user's name in the top bar means signed in
  const signedIn = page.locator('.user-display-name');
  const confirm = page.getByRole('button', { name: /^(Anmelden|Sign in)$/ });
  await expect(signedIn.or(confirm)).toBeVisible({ timeout: 60_000 });
  if (await confirm.isVisible()) {
    await confirm.click();
    await expect(signedIn).toBeVisible({ timeout: 60_000 });
  }
}

/** Signs the user in to the app in a fresh browser context and returns the app's access token. */
export async function accessToken(browser: Browser, username: string): Promise<string> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await signIn(page, username);
    // The app keeps the token in the browser's storage once the OIDC login has gone through
    const readToken = () =>
      page.evaluate(() => {
        for (const store of [sessionStorage, localStorage]) {
          for (let i = 0; i < store.length; i++) {
            const match = /"access_token":"([^"]+)"/.exec(store.getItem(store.key(i)!) ?? '');
            if (match) return match[1];
          }
        }
        return null;
      });
    await expect.poll(readToken, { message: `access token for ${username}`, timeout: 30_000 }).toBeTruthy();
    return (await readToken())!;
  } finally {
    await context.close();
  }
}

/** SAM's REST API with a bearer token; every call fails the run on an error status. */
export class SamApi {
  private constructor(private readonly api: APIRequestContext) {}

  static async create(token: string): Promise<SamApi> {
    return new SamApi(
      await request.newContext({ baseURL: API_URL + '/', extraHTTPHeaders: { Authorization: `Bearer ${token}` } }),
    );
  }

  async get<T>(path: string, params?: Record<string, string | number>): Promise<T> {
    const res = await this.api.get(path, { params });
    await this.check('GET', path, res.status(), res.ok(), () => res.text());
    return (await res.json()) as T;
  }

  /** GET that answers `null` for a 404 instead of failing. */
  async find<T>(path: string): Promise<T | null> {
    const res = await this.api.get(path);
    if (res.status() === 404) return null;
    await this.check('GET', path, res.status(), res.ok(), () => res.text());
    return (await res.json()) as T;
  }

  async post<T = unknown>(path: string, data?: unknown): Promise<T> {
    const res = await this.api.post(path, { data });
    await this.check('POST', path, res.status(), res.ok(), () => res.text());
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async put(path: string, data?: unknown): Promise<void> {
    const res = await this.api.put(path, { data });
    await this.check('PUT', path, res.status(), res.ok(), () => res.text());
  }

  async delete(path: string): Promise<void> {
    const res = await this.api.delete(path);
    if (res.status() === 404) return;
    await this.check('DELETE', path, res.status(), res.ok(), () => res.text());
  }

  async upload(path: string, fileName: string, pdf: Buffer): Promise<void> {
    const res = await this.api.post(path, {
      multipart: { type: 'PART', file: { name: fileName, mimeType: 'application/pdf', buffer: pdf } },
    });
    await this.check('POST', path, res.status(), res.ok(), () => res.text());
  }

  dispose(): Promise<void> {
    return this.api.dispose();
  }

  private async check(method: string, path: string, status: number, ok: boolean, body: () => Promise<string>) {
    if (!ok) throw new Error(`${method} ${path} -> ${status} ${(await body()).slice(0, 300)}`);
  }
}
