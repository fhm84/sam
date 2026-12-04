# UI & Personalisation

## Layout modes

The Sakai-based layout supports three sidebar modes (persisted in `localStorage`):

| Mode | Description |
|------|-------------|
| Static | Sidebar always visible |
| Overlay | Sidebar overlays content |
| Slim | Icon-only sidebar |

## Theme

- **Light** and **dark** mode, toggleable from the topbar.
- Colours driven by CSS custom properties (Optimus UI Aura preset).

## Language

- **English** (default) and **German** — selectable from the topbar.
- Translations loaded from `public/i18n/{en,de}.json`.
- All UI strings, enum labels, and messages are fully translated in both languages.

## Home page

The home page links the areas the user can open (cards and the admin links follow their roles).
A login with an active seat also gets a **"Für Sie"** section on top (access model task 17):

- **Zum Anspielen** — a card per ensemble with a trial collection, with the number of pieces
  added within 14 days (or of all pieces);
- **Meine Stimmen** — [My Parts](my-parts.md);
- **Meine Sammlungen** — up to six collections released to their ensembles inside the visibility
  window, upcoming concert dates first, each with its date, piece count and new pieces; "Alle
  Sammlungen" leads to the full list. From `GET /api/me/collections`, which applies the window
  whether or not released-only reading is on.

Areas the user can't use are left out, on the home page and in the menu: the "Noten" archive
browser for those who don't read the whole archive (the sheet page stays reachable from
collections), "Meine Freigaben" for everyone but the librarian, the admin and conductors (only
they create share links). A login without a seat sees only the way to their own data.

## User preferences page

`/user/preferences` — configure layout, theme, and language. Settings persisted in `localStorage`.

## Related

- [My Parts](my-parts.md) — the personalised content view
