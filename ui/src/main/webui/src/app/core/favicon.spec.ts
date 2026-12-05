import { vi } from 'vitest';
import { FAVICON_BASE_COLOR, applyFavicon, recolorFavicon, resetFaviconCache } from './favicon';

const SVG = `<svg><rect fill="${FAVICON_BASE_COLOR}"/><path fill="#ffffff"/></svg>`;

describe('favicon', () => {
  let link: HTMLLinkElement;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resetFaviconCache();
    link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    link.setAttribute('href', 'favicon.svg');
    document.head.appendChild(link);
    fetchMock = vi.fn().mockResolvedValue(new Response(SVG, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    link.remove();
    vi.unstubAllGlobals();
  });

  const decoded = () => decodeURIComponent(link.getAttribute('href')!.replace('data:image/svg+xml,', ''));

  it('recolours only the base colour', () => {
    expect(recolorFavicon(SVG, '#334155')).toBe('<svg><rect fill="#334155"/><path fill="#ffffff"/></svg>');
  });

  it('uses the file itself for the default colour, without fetching it', async () => {
    link.setAttribute('href', 'data:image/svg+xml,old');

    await applyFavicon(FAVICON_BASE_COLOR.toUpperCase());

    expect(link.getAttribute('href')).toBe('favicon.svg');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sets a recoloured data URL for another scheme and fetches the file only once', async () => {
    await applyFavicon('#334155');
    expect(link.getAttribute('href')).toMatch(/^data:image\/svg\+xml,/);
    expect(decoded()).toContain('fill="#334155"');

    await applyFavicon('#9f1239');
    expect(decoded()).toContain('fill="#9f1239"');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the current icon when the file cannot be loaded, and tries again next time', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));

    await applyFavicon('#334155');
    expect(link.getAttribute('href')).toBe('favicon.svg');

    await applyFavicon('#334155');
    expect(decoded()).toContain('fill="#334155"');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('lets the latest change win over a slower earlier one', async () => {
    let release!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (release = resolve)));

    const slow = applyFavicon('#334155');
    await applyFavicon(FAVICON_BASE_COLOR);
    release(new Response(SVG, { status: 200 }));
    await slow;

    expect(link.getAttribute('href')).toBe('favicon.svg');
  });

  it('does nothing without an SVG icon link', async () => {
    link.remove();

    await expect(applyFavicon('#334155')).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
