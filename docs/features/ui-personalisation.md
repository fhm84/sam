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
- **Colour scheme:** indigo by default; five others on the [preferences page](#user-preferences-page).

## Language

- **English** (default) and **German** — selectable from the topbar.
- Translations loaded from `public/i18n/{en,de}.json`.
- All UI strings, enum labels, and messages are fully translated in both languages.

## Home page

The home page shows what concerns the user; the way to every area is the menu. For the librarian
and the admin it has two tabs, [Eingang](#inbox) and [Ensemble](#coverage). The tab is in the
address (`/?tab=ensemble`), so that "back" leads to the same one. Only a login that reads the
archive without a seat, for whom there is nothing of their own to show, gets links to the sheets,
collections and members.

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

### Inbox

The tab *Eingang*, for the librarian and the admin:

- **Numbers** (`GET /api/home/inbox-stats`): uploaded documents that belong to no piece yet, pieces
  added in the last seven days, and parts without an archive location. The last one is there only
  once a part in the archive has a location: a band that doesn't record them isn't told that all
  are missing.
- **Aktivität** (`GET /api/home/activity`): new pieces, documents assigned with AI, and members who
  joined or left an ensemble in the last 30 days. The same kind of thing on one day is one line, so
  an import of 700 pieces is too. It doesn't say who did it
  ([why](event-log.md#activity-on-the-start-page)).
- **Schnell hochladen:** uploads files as unassigned documents, like the Uploads page.

### Coverage

The tab *Ensemble* of the librarian and the admin (every ensemble), and for conductors a section
below their collections (their ensembles): how much of the archive an ensemble can play, from the
[coverage reports](ensembles-coverage.md#coverage-reports). It starts with the next concert's
ensemble; with several ensembles there is a choice.

- **Numbers:** pieces in the archive, complete, playable and not playable, with their share.
- **Fehlt am häufigsten:** the six voices missing in most pieces, and how many pieces each alone
  would make playable. A click on that lists these pieces. Below it, *Das hilft am meisten*: the
  [recommended voices](ensembles-coverage.md#coverage-reports), alone and in pairs, and how many more
  pieces would be playable with them.
- **Nur eine Pflichtstimme fehlt:** the pieces that lack a single required voice, and which.

An ensemble without voices has no coverage; the section says so and leads to its voices. The next
concert stays above the tabs.

Areas the user can't use are left out of the menu: the "Noten" archive
browser for those who don't read the whole archive (the sheet page stays reachable from
collections), "Meine Freigaben" for everyone but the librarian, the admin and conductors (only
they create share links). A login without a seat sees only the way to their own data.

## User preferences page

`/user/preferences` — configure layout, theme, colour scheme, and language. Settings persisted in `localStorage`.

## Related

- [My Parts](my-parts.md) — the personalised content view
