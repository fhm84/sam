import { Locale } from './translation.service';

/**
 * Not in the translation files: those are loaded while the app starts, so they may be what is
 * missing.
 */
const TEXTS: Record<Locale, { title: string; hint: string; retry: string }> = {
  en: {
    title: 'SAM can’t be reached right now',
    hint: 'Please try again in a few minutes. If it stays like this, tell the person who looks after SAM for you.',
    retry: 'Try again',
  },
  de: {
    title: 'SAM ist gerade nicht erreichbar',
    hint: 'Bitte versuche es in ein paar Minuten noch einmal. Wenn es so bleibt, sag der Person Bescheid, die SAM bei euch betreut.',
    retry: 'Erneut versuchen',
  },
};

/**
 * Reloads the page, so the user arrives where they wanted to go. Except on the way back from the
 * login: its code in the address works only once, so start over without it. The page to return
 * to is remembered apart from the address (`POST_LOGIN_URL_KEY`).
 */
export function tryAgain(location: Pick<Location, 'search' | 'reload' | 'replace'>): void {
  if (new URLSearchParams(location.search).has('state')) {
    location.replace('/');
  } else {
    location.reload();
  }
}

/**
 * What the user sees when the app couldn't start, instead of an empty page: the server or the
 * login provider doesn't answer. Plain DOM, as Angular may not be running then.
 */
export function showStartFailure(
  locale: Locale,
  doc: Document = document,
  retry: () => void = () => tryAgain(window.location),
): void {
  const texts = TEXTS[locale];
  doc.documentElement.lang = locale;

  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string): HTMLElementTagNameMap[K] => {
    const created = doc.createElement(tag);
    created.textContent = text;
    return created;
  };
  const button = element('button', texts.retry);
  button.type = 'button';
  button.addEventListener('click', () => {
    button.disabled = true;
    retry();
  });
  const message = element('div', '');
  message.setAttribute('role', 'alert');
  message.append(element('h1', texts.title), element('p', texts.hint));

  const page = element('main', '');
  page.className = 'start-failure';
  page.append(message, button);
  (doc.querySelector('app-root') ?? doc.body).replaceChildren(page);
}
