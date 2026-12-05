/**
 * The tab icon follows the user's colour scheme: public/favicon.svg is drawn in the default
 * (indigo) colour, and for any other scheme the same file is recoloured and set as a data URL.
 * The colour is the same in light and dark mode. favicon.ico stays indigo for browsers without
 * SVG icons.
 */

/** The colour public/favicon.svg is drawn in: the indigo scheme's accent. */
export const FAVICON_BASE_COLOR = '#3730a3';

const FAVICON_URL = 'favicon.svg';
const LINK_SELECTOR = 'link[rel="icon"][type="image/svg+xml"]';

let faviconSvg: Promise<string | null> | undefined;
/** Counts calls, so a slow fetch can't overwrite the icon of a later scheme change. */
let latestCall = 0;

/** Returns the favicon SVG with its square in {@code color}. */
export function recolorFavicon(svg: string, color: string): string {
  return svg.replaceAll(FAVICON_BASE_COLOR, color);
}

/**
 * Points the SVG icon link at the favicon in {@code color}. The default colour uses the file
 * itself, so most users never fetch it twice; a failed fetch leaves the current icon alone.
 */
export async function applyFavicon(color: string, doc: Document = document): Promise<void> {
  const call = ++latestCall;
  const link = doc.querySelector<HTMLLinkElement>(LINK_SELECTOR);
  if (!link) return;
  if (color.toLowerCase() === FAVICON_BASE_COLOR) {
    link.href = FAVICON_URL;
    return;
  }
  faviconSvg ??= fetch(FAVICON_URL)
    .then((r) => (r.ok ? r.text() : null))
    .catch(() => null);
  const svg = await faviconSvg;
  if (svg === null) {
    faviconSvg = undefined; // try again on the next change
    return;
  }
  if (call !== latestCall) return;
  link.href = 'data:image/svg+xml,' + encodeURIComponent(recolorFavicon(svg, color));
}

/** Forgets the cached SVG; for tests. */
export function resetFaviconCache(): void {
  faviconSvg = undefined;
}
