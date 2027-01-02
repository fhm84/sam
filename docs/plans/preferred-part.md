# Plan: Preferred Part per Seat

Roadmap: [Preferred part per seat](../roadmap.md#preferred-part-per-seat--planned)
· Tracking issue: [#621](https://github.com/fhm84/sam/issues/621) (milestone [Everyday use](https://github.com/fhm84/sam/milestone/2))
· Features: [My Parts](../features/my-parts.md), [Ensembles & Coverage](../features/ensembles-coverage.md)
· Needed by: [personal concert folder](../roadmap.md#personal-concert-folder--planned)
· Design: the prototype has no board for it

**Why:** SAM finds a member's parts by instrument, so every trumpeter gets the 1st, 2nd and 3rd
trumpet of each piece. Somebody who always plays 2nd has to pick it out every time, and "Download my
parts" contains three times as much as they need.

## Design

A seat gets an optional, ordered list of part numbers, e.g. "2, 3, 1": the 2nd part, else the 3rd,
else the 1st. In each piece, the first number that the piece has is the member's **preferred part**.

```mermaid
flowchart TD
    A["Parts for the seat's instrument<br/>that the caller may read"] --> B{List set?}
    B -- no --> Z["All of them, as today"]
    B -- yes --> C{Only one part<br/>for the instrument?}
    C -- yes --> Y["That one"]
    C -- no --> D{Does a part have<br/>a number of the list?}
    D -- yes --> X["The part with the first number that fits;<br/>the others one tap away"]
    D -- no --> Z
```

### How a number finds its part

Part labels are free text, but in practice nearly always a number. Counted in an archive with 715
pieces and 22,257 parts:

| Part label | Parts |
|---|---|
| A number only ("1.", "2.") | 20,373 |
| Empty | 1,851 |
| "Solo" | 19 |
| A number with text ("1. Solo") | 14 |

The empty ones are nearly all the only part of their instrument, where there is nothing to choose.
So no new field on the part is needed: **its numbers are the numbers in its label**. "2.", "2nd
Trumpet" and "Trumpet 2" are all the 2nd part, and "1./2." is both the 1st and the 2nd. A part
without a number ("Solo", empty) fits no number in the list.

The list is needed, rather than a single number: where an instrument has several parts in a piece
(6,023 times in this archive), the 2nd is missing in about 3 % of the cases and the 3rd in 45 %.

### Rules

- **It sorts and preselects, nothing else.** Who may read what stays as it is
  ([ADR-0021](../architecture/decisions/adr-0021-access-model.md)); the choice is made among the
  parts the caller reads already. Coverage doesn't use it.
- **No part goes missing without a word.** If no number fits, all parts of the instrument are shown
  and downloaded, as today. Several parts with the same number ("1." and "1. Solo") all count.
- **Files play no role in the choice.** If the preferred part has no file but another one has, the
  preferred part stays the preferred part, and the contents page lists it as "without a file", as
  today. A silently swapped part would only be noticed at the rehearsal.
- **Each seat has its own list**, as somebody may play 2nd trumpet in one ensemble and 1st in
  another. In a collection with an ensemble, the seats in that ensemble decide about the instruments
  they play. Other instruments, My Parts and a collection without one go by all active seats; if
  their lists choose different parts, each of these is preferred.
- **Stand-in parts** stay as they are.

### API

- `EnsembleMembership` and `CreateEnsembleMembership` get `preferredParts`, a list of numbers from 1
  to 9 without repeats; an empty list clears it. Anything else is a `400`.
- `SheetWithMyParts` and `CollectionItem` get `preferredPartIds` next to `myInstrumentations`, which
  keeps all own parts. An empty list means no preference, so the client shows all parts as today.
  The rule lives on the server only.
- `GET /sheet-collections/{id}/my-parts` contains the preferred parts; `allOwnParts=true` contains
  all parts of the own instruments. Without a list on the seat, both are the same.

### UI

- **Member of an ensemble** (add and edit dialog): a field "Preferred part" with the numbers in order, and a
  column in the members table.
- **My Parts, collection, next concert:** the preferred part is the button; "+2" beside it opens the
  other parts of the instrument.
- **Download my parts:** contains the preferred parts; the menu offers "All parts of my instrument"
  to those who have a list.
- **My data** shows the preferred part with each seat, as it is stored about the member.

## Decisions

Agreed on 2027-01-01.

1. **The librarian and the admin set the list**, as they edit seats today. Members can read it.
   Letting members set their own can follow once somebody asks for it; it would be another write on
   the caller's own data.
2. **The download contains the preferred parts** unless all are asked for, as that is the point of the
   list. It changes only for members who have one.

## Tasks

| # | Task | Status |
|---|------|--------|
| 1 | Server: `preferredParts` on the seat (migration, `_AUD` table, DTOs, validation), the rule as one class without database access, with unit tests for the labels above, missing numbers and several seats. | [#622](https://github.com/fhm84/sam/issues/622) |
| 2 | Server: `preferredPartIds` in My Parts and the collection's items, which the next concert uses too; the download with `allOwnParts`. Tests as member, substitute and member of two ensembles; `ReadAccessTest` stays green. | [#623](https://github.com/fhm84/sam/issues/623) |
| 3 | UI: the field and the column for the ensemble's members, and My data. | [#624](https://github.com/fhm84/sam/issues/624) |
| 4 | UI: My Parts, collection, next concert and the download menu; browser check on phone and desktop in both languages; feature pages, glossary and the user guide. | [#625](https://github.com/fhm84/sam/issues/625) |

## Not in this plan

- **Who plays what in one concert** ("Anna plays 3rd in this one"): a correction per piece belongs to
  the [personal concert folder](../roadmap.md#personal-concert-folder--planned).
- **The piece's own page** keeps marking all parts of the own instrument as "My part".
- **A suggestion from the voice's name** ("2. Trompete" → 2), and "Solo" as a choice: both are easy
  to add if the numbers turn out not to be enough.

## Key files

- Seat: `EnsembleMembershipEntity`, `EnsembleMembershipService`, `ensemble-memberships.html`
- Own parts: `AccessContext.ownInstrumentIds`, `MyPartsService`, `SheetCollectionService.partsFor`,
  `MyCollectionPartsService`
- UI: `my-parts-page`, `collection-sheets`, `next-concert`, `part-download`, `my-data`
