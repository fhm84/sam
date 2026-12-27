# Instruments

A canonical instrument catalogue used across instrumentations and ensemble voice definitions.

## Metadata fields

| Field | Type | Notes |
|-------|------|-------|
| ID | String (slug) | Unique, immutable key, e.g. `trumpet-bb` |
| Name | String (required) | Canonical name, e.g. "Bb Trumpet" |
| Display name | String | Short name shown in UI |
| Transposition | Enum | Concert pitch key: `C` · `Bb` · `Eb` · `F` · `Ab` · `D` · `A` · `G` |
| Family | Enum | `BRASS` · `WOODWIND` · `STRING` · `PERCUSSION` · `KEYBOARD` · `VOICE` · `OTHER` |
| Default clef | Enum | Instrument-level default (`Clef`). Instrumentations can still override it |
| Aliases | List of strings | Alternative spellings / abbreviations (e.g. "Flh.", "Flügelhorn"). Ordered and audited. Instrument pickers find an instrument by them too. Not yet used by classification matching (see [plan](../plans/classification-enhancements.md)) |
| Catalogue section / position | String / Integer | Section: free text, e.g. "Brass · High". Position: the place within the family in [score order](#score-order), smallest first |

## Actions

- **Create / edit / delete** via a dialog. An instrument still in use can't be deleted (409,
  the error names every use): by parts, voice options, ensemble seats or members' instrument
  lists, or by an active share link limited to it (revoke the link first, see
  [Shares](shares.md#instrument-limited-collection-links)).
- Paginated list with search by name and filter by transposition.

## Score order

Parts are listed from the top of a score to the bottom: score, woodwind, brass, percussion,
keyboards, strings, vocals, others. Nothing has to be filled in for that: SAM knows the usual
instruments of a wind band by their German and English names (`ScoreOrder`).

- The **family** decides the section, except for scores, which always come first. Without a family,
  or with `OTHER`, the name does.
- The **catalogue position** decides the place within the section. The instruments SAM knows stand
  10 apart (first woodwind 10, second 20, …), so a position such as 25 puts an instrument between two
  of them.
- An instrument SAM doesn't know, without a position, stands at the end of its section.
- The same place: by name, then C, Bb, F, Eb, then the other transpositions.

The list of instruments itself isn't in score order.

## Related

- [Instrumentations](instrumentations.md) — where instruments are referenced per sheet
- [Ensembles & Coverage](ensembles-coverage.md) — voice options reference instruments
