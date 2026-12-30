import { vi } from 'vitest';
import { showStartFailure, tryAgain } from './start-failure';

describe('showStartFailure', () => {
  let doc: Document;

  beforeEach(() => {
    doc = document.implementation.createHTMLDocument();
    doc.body.append(doc.createElement('app-root'));
  });

  it('says in the user’s language that SAM can’t be reached', () => {
    showStartFailure('de', doc);

    expect(doc.documentElement.lang).toBe('de');
    expect(doc.querySelector('app-root [role="alert"] h1')!.textContent).toBe('SAM ist gerade nicht erreichbar');
    expect(doc.querySelector('button')!.textContent).toBe('Erneut versuchen');

    showStartFailure('en', doc);

    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(doc.querySelector('h1')!.textContent).toBe('SAM can’t be reached right now');
  });

  it('tries again once per click', () => {
    const retry = vi.fn();
    showStartFailure('en', doc, retry);
    expect(retry).not.toHaveBeenCalled();

    const button = doc.querySelector('button')!;
    button.click();
    button.click();

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('reloads the page, but does not send a used login code again', () => {
    const location = { search: '?filter=march', reload: vi.fn(), replace: vi.fn() };
    tryAgain(location);
    expect(location.reload).toHaveBeenCalledOnce();
    expect(location.replace).not.toHaveBeenCalled();

    tryAgain({ ...location, search: '?code=abc&state=xyz' });
    expect(location.reload).toHaveBeenCalledOnce();
    expect(location.replace).toHaveBeenCalledWith('/');
  });

  it('shows without the app’s root element, too', () => {
    doc.body.replaceChildren();

    showStartFailure('en', doc);

    expect(doc.body.querySelector('main.start-failure')).not.toBeNull();
  });
});
