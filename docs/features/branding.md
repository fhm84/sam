# Band Branding

An installation can show the band's **name** and **logo** next to SAM's own logo, and link
the band's **privacy policy** and **imprint**. Without configuration nothing changes; no logo
is part of the repository or the images.

## Where it shows

| Place | What |
|---|---|
| Top bar | Logo and name after the SAM logo, separated by a line; below 640 px the logo alone; on phones (below 480 px) the logo takes the place of the "SAM" text (SAM's icon stays) and the user menu shows its icon only |
| Public share page (`/share/{token}`) | Name and logo in the header, so guests see whose sheets they were sent |
| Collection TOC PDF | Name above the title, logo at the top right (scaled into 5 cm × 1.6 cm) |
| Foot of every page, and of the share page | "Datenschutz" / "Impressum" (EN: "Privacy policy" / "Imprint"), opening the band's pages in a new tab; the footer line is gone when neither is set |

The login page belongs to the OIDC provider; Pocket ID has its own logo setting.

## Configuration

| Property | Env var | Meaning |
|---|---|---|
| `sam.branding.name` | `SAM_BRANDING_NAME` | The band's name |
| `sam.branding.logo` | `SAM_BRANDING_LOGO` | Path to the logo file: SVG, PNG, JPEG, GIF or WebP, at most 1 MiB |
| `sam.branding.print-logo` | `SAM_BRANDING_PRINT_LOGO` | PNG, JPEG or GIF for PDFs; defaults to the logo when that is one of these |
| `sam.branding.privacy-url` | `SAM_BRANDING_PRIVACY_URL` | The band's privacy policy, e.g. `https://musikverein.example/datenschutz` |
| `sam.branding.imprint-url` | `SAM_BRANDING_IMPRINT_URL` | The band's imprint |

The two links take absolute `http(s)` addresses only; anything else (a relative path, a
`javascript:` URL) is left out with a warning in the log. What the privacy policy should say
about SAM: [privacy policy note](../architecture/production-setup.md#privacy-policy-note).

The PDF renderer (Flying Saucer) can't draw SVG: with an SVG logo, set a PNG as
`print-logo`, or the TOC goes without a logo. Export one with transparent background from
the SVG (Inkscape, or any browser via a canvas); about 600 px on the long side is plenty for
the 1.6 cm it's printed at. Portrait logos such as a crest work well: the top bar and the
share page size the logo by height. The type is detected from the file's content,
not its name. Files are read once at startup; after replacing one, restart `sam-server`. A
file that can't be used (missing, too large, not an image) is left out with a warning in the
log, and SAM starts anyway.

In production, put the files into `branding/` next to `docker-compose.prod.yml` (mounted
read-only as `/branding`, see [production setup](../architecture/production-setup.md#3-deploy-the-stack))
and set, for example, `SAM_BRANDING_LOGO=/branding/logo.svg` in `.env`.

## How it works

`BrandingService` (`server/.../branding/`) loads the files at startup; `BrandingResource`
serves them at `GET /api/public/branding` (`{ name, logoVersion, privacyUrl, imprintUrl }`) and
`GET /api/public/branding/logo?v=<logoVersion>`. Both are public: the share page needs them
without a login. `logoVersion` is a hash of the file, so the browser may cache the logo for
good (`immutable`) and still gets a new one after a change; the logo response carries a
restrictive `Content-Security-Policy` (`sandbox`), so an SVG opened directly can't run
scripts; Caddy keeps it and adds its own CSP only to responses without one. The UI
reads both once (`BrandingService` in `ui/.../core/`); `LegalLinks` (`ui/.../shared/components/`)
renders the two links below the content area of the app layout and at the end of the share
page. The TOC gets the print logo as a data URI, which the renderer decodes without fetching
anything.

## Related

- [Roadmap: band branding](../roadmap.md#band-branding-logo-and-name--in-progress) — what's next (admin upload, per-ensemble logo)
- [Roadmap: watermarking](../roadmap.md#watermarking-on-shared--downloaded-documents--idea) — the logo on shared PDFs
- [Shares & Public Access](shares.md)
- [Collections & Setlists](collections.md) — the TOC export
