# My Parts

A personalised, read-only view for members with a login showing only the sheets that contain at least one instrumentation for their instrument(s).

## How it works

1. The server resolves the calling user's `userId` (OIDC `sub` claim) to a `Member` profile.
2. All `EnsembleMembership` rows (seats) of that member are collected. The `instrument_id` of each non-null instrument membership is gathered into a set.
3. `GET /api/me/parts` returns sheets that contain **at least one** `Instrumentation` whose `instrument_id` is in that set — regardless of which ensemble voice the member is assigned to.
4. Each sheet in the response carries a `myInstrumentations` field containing only the subset of that sheet's instrumentations that match the member's instruments. Other instrumentations are not included.

**Substitutes and guests** (only `SUBSTITUTE` / `GUEST` seats, with released-only reading on) match on their *active* seats' instruments only: an ended seat's instrument neither lists sheets nor counts in `totalCount`, as they no longer read those parts ([ADR-0021](../architecture/decisions/adr-0021-access-model.md)). With released-only reading on, everyone else sees only the sheets released to them, too.

**Matching is instrument-based, not voice-based.** A doubling musician (Bb Trumpet + Flugelhorn memberships) sees all Bb Trumpet and Flugelhorn instrumentations for every sheet. This is intentional for small ensembles where part assignment is flexible.

## Preferred part

A seat can name the parts it plays by number, best first: "2, 3, 1" is the 2nd, else the 3rd, else the
1st (`preferredParts` of the [seat](ensembles-coverage.md)). The librarian and the admin set it where they edit
the ensemble's members, and the member sees it on [My data](members.md). In each piece, the first number the
piece has is the member's preferred part. `preferredPartIds` next to `myInstrumentations` names it, here and on a
collection's items; `myInstrumentations` keeps all own parts.

- The number is read from the part label: "2.", "2nd Trumpet" and "Trumpet 2" are the 2nd part, "1./2."
  is both. Several parts with the same number are all preferred.
- If no number fits, or the seat has no list, all parts of the instrument count alike and
  `preferredPartIds` is empty.
- **Several seats:** in a collection, the seats in its ensemble decide about the instruments they play.
  Other instruments, a collection without an ensemble and My Parts go by all active seats; if they
  choose different parts, each of these is preferred.
- "Download my parts" has the preferred parts, `allOwnParts=true` adds the others. Files play no role
  in the choice: a preferred part without a file is listed as such, not swapped for another.
- It only chooses among the parts the member reads; who may read what doesn't change.

## Empty-state cases

| Situation | Response |
|---|---|
| User's OIDC `sub` does not match any `Member.userId` | Empty list + hint to contact librarian |
| Member is on the roster but has no instrument assignment (conductor-only) | Empty list |
| No sheets contain the member's instruments | Empty list |

## Endpoint

`GET /api/me/parts?page=0&size=20` — paginated, sorted alphabetically by title.

## Angular UI

Route `/my-parts` — paginated table with columns: Piece (title + subtitle, links to sheet detail), Composer, Genre (translated), My Parts (a button with instrument+partLabel for each matching instrumentation, in part order: 1st, 2nd, 3rd). The button downloads the part's file; a part with several files lists them to choose from, and one without a file is a muted, dashed label ("ohne Datei") instead. An eye beside the button shows a PDF or picture without downloading it ([Preview](documents.md#preview)). Only files the user may read count. Below each part stands where its printed copy is (`physicalLocation`), or that it is lost (`physicalCondition` = `LOST`; the location is left out then); every member sees this for their own parts, also without access to the whole archive. On a phone only the piece and the parts are shown. Translated as "Meine Stimmen" in German.

## Own and stand-in parts elsewhere

`GET /api/me/access` returns the caller's own instruments (those of their active seats; for a seat without an instrument, its voice's `PRIMARY` options — decided 2026-12-04) and their **stand-in** instruments: the `ALTERNATE` and `FALLBACK` options of their seats' voices, minus their own (a `PRIMARY` option played by someone else doesn't count). Substitutes and guests get none, as they don't read stand-in parts.

- **Sheet detail:** own parts are highlighted (accent stripe, "My part" tag), stand-in parts more weakly (dashed stripe, "Stand-in" tag); "Only my parts" filters the parts table to both; it starts on for musicians and off for the librarian and the admin. The piece's export of every part (*Als ZIP exportieren*) is left out for a musician with own parts, as on a collection.
- **Collection view:** a column with the same buttons per piece; the "My parts" filter keeps the pieces with an own or stand-in part (the same definition); "Download my parts" — see [Collections](collections.md#actions).

## Related

- [ADR-0001](../architecture/decisions/adr-0001-musician-user-linking.md) — how logins map to musicians
- [Ensembles & Coverage](ensembles-coverage.md) — the memberships that drive matching
