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
  window, upcoming concert dates first and without the [next concert](#next-concert), which has
  its own card; each with its date, piece count and new pieces; "Alle
  Sammlungen" leads to the full list. From `GET /api/me/collections`, which applies the window
  whether or not released-only reading is on.

### Next concert

Above that section, the soonest setlist dated today or later, from
`GET /api/me/collections/next-concert` (`204` without one): how soon it is, date, start time and
end (marked `~` when a piece has no length), venue, ensemble, number of pieces, and the way to
the collection. What it offers depends on the reader:

- **With a seat:** the concert of their own ensembles, with its programme: their own part per
  piece to download or preview, else a stand-in, else "no part for you". Five entries at first,
  all of them on a tap. Someone who plays no instrument (a conductor) gets the programme alone.
- **Conductors** also see a concert of their ensemble that isn't released yet, marked as such.
- **The librarian and the admin** get another ensemble's when their own have none.
- Those who manage the ensemble's collections see how many pieces lack a required voice
  ([coverage](../architecture/concepts/coverage.md)), once the ensemble has voices and every
  piece has been evaluated.

A released concert outside its visibility window is only the librarian's and the admin's next
one, not that of conductors or members with full archive access, who can still open it.
A private draft is nobody's next concert, not even its creator's.

### Coverage

Below, for the librarian and the admin (every ensemble) and conductors (theirs): how much of the
archive an ensemble can play, from the
[coverage reports](ensembles-coverage.md#coverage-reports). It starts with the next concert's
ensemble; with several ensembles there is a choice.

- **Numbers:** pieces in the archive, complete, playable and not playable, with their share.
- **Fehlt am häufigsten:** the six voices missing in most pieces, and how many pieces each alone
  would make playable. A click on that lists these pieces.
- **Nur eine Pflichtstimme fehlt:** the pieces that lack a single required voice, and which.

An ensemble without voices has no coverage; the section says so and leads to its voices.

Areas the user can't use are left out, on the home page and in the menu: the "Noten" archive
browser for those who don't read the whole archive (the sheet page stays reachable from
collections), "Meine Freigaben" for everyone but the librarian, the admin and conductors (only
they create share links). A login without a seat sees only the way to their own data.

## User preferences page

`/user/preferences` — configure layout, theme, and language. Settings persisted in `localStorage`.

## Related

- [My Parts](my-parts.md) — the personalised content view
