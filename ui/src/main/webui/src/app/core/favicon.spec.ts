import { vi } from 'vitest';
import { FAVICON_BASE_COLOR, applyFavicon, recolorFavicon, resetFaviconCache } from './favicon';

const SVG = `<svg><rect fill="${FAVICON_BASE_COLOR}"/><path fill="#ffffff"/></svg>`;
const svgResponse = (body = SVG) => new Response(body, { status: 200, headers: { 'Content-Type': 'image/svg+xml' } });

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
    fetchMock = vi.fn().mockImplementation(() => Promise.resolve(svgResponse()));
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

  it('matches the base colour in any case and takes the new colour literally', () => {
    const upper = SVG.replace(FAVICON_BASE_COLOR, FAVICON_BASE_COLOR.toUpperCase());
    expect(recolorFavicon(upper, '#334155')).toContain('fill="#334155"');
    expect(recolorFavicon(SVG, '$&')).toContain('fill="$&"');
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

  it('ignores an answer that is not an SVG, such as the SPA fallback page', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<!doctype html><html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );

    await applyFavicon('#334155');
    expect(link.getAttribute('href')).toBe('favicon.svg');
  });

  it('lets the latest change win over a slower earlier one', async () => {
    let release!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (release = resolve)));

    const slow = applyFavicon('#334155');
    await applyFavicon(FAVICON_BASE_COLOR);
    release(svgResponse());
    await slow;

    expect(link.getAttribute('href')).toBe('favicon.svg');
  });

  it('does nothing without an SVG icon link', async () => {
    link.remove();

    await expect(applyFavicon('#334155')).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
