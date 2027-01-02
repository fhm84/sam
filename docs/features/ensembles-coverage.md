# Ensembles & Coverage

Model the target instrumentation of a band, then evaluate how well a piece is covered.
Scoring internals: [Coverage Evaluation concept](../architecture/concepts/coverage.md).

## Ensemble definition

An ensemble represents a band configuration (e.g. "Brass Quintet", "20-piece Blaskapelle").

### Voices

Each ensemble has a list of **voices** (instrument groups):

| Field | Description |
|-------|-------------|
| Label | Display name (e.g. "1. Trumpet", "Tenorhorn", "Tuba") |
| Required | Whether the voice must be covered for the piece to be playable |
| Min count | Minimum number of parts for playability |
| Target count | Ideal number of parts |
| Weight | Musical importance for scoring (higher = more impact on overall score) |

### Voice options

Each voice has one or more instrument options modelling substitution:

| Type | Description |
|------|-------------|
| `PRIMARY` | Ideal instrument for this voice |
| `ALTERNATE` | Accepted substitute |
| `FALLBACK` | Last resort |

Each option has a **factor** (0.0–1.0): 1.0 = ideal, lower values downweight substitute quality.

## Coverage evaluation

`GET /sheets/{id}/coverage` evaluates the piece on demand for every ensemble that has voices: those
that can play it first, then by score. `?ensemble={ensembleId}` limits the list to that one. Each
result has an overall score, a status and a per-voice breakdown with the effective part count and the
parts that cover the voice. Each part says what it counts and why:

| Field of a part | Meaning |
|-----------------|---------|
| `partId` | The part (instrumentation) itself |
| `optionType`, `substituteFactor` | Whether the voice's own instrument or a stand-in plays it, and the factor of that voice option |
| `notationFactor` | What clef and notation take off (1.0 = nothing) |
| `condition` | The state of the printed copy, if known. Only information: it doesn't change the score |

The API sends no texts; the UI words them in the user's language.

The piece shows this under *Abdeckung* (a tab in the side panel, a section on its page), to the
librarian, the admin and conductors. With several ensembles they choose one from a list with each
one's score; it starts with the ensemble the list is filtered by, or else one the user conducts.
Each voice names its parts and why one counts less. A part whose paper is lost and that has no PDF
or image is marked with a warning: nobody can play from it, though it still counts.

How the score is computed — voice priority, greedy instrumentation allocation, the
base score, clef/notation modifiers, and the exact status thresholds — is documented
once in the [Coverage Evaluation concept](../architecture/concepts/coverage.md).

**Status classification:**

| Status | Meaning |
|--------|---------|
| `INCOMPLETE` | One or more required voices are not sufficiently covered — not playable |
| `PLAYABLE` | All required voices covered, but overall coverage is still thin |
| `COMPLETE` | All required voices covered with good balance |

## Coverage snapshots

Coverage is stored for every ensemble and piece as a **snapshot** and shown as a colour-coded badge in the sheets list. Snapshots follow every change by themselves: a piece is evaluated again as soon as one of its parts is saved, and a whole ensemble shortly after one of its voices changed. The Sheets page says when that last happened. An ensemble without voices has no coverage.

`POST /ensembles/{id}/coverage/compute` ("Recompute" on the Sheets page) rebuilds an ensemble's snapshots by hand; normal use doesn't need it. How it works: [Coverage evaluation](../architecture/concepts/coverage.md).

## Coverage reports

What the snapshots say about the whole archive, for the librarian and the admin, and for conductors
about the ensembles they conduct (403 otherwise). The [start page](ui-personalisation.md#coverage)
shows them.

| `GET /ensembles/{id}/coverage/…` | Content |
|----------------------------------|---------|
| `counts` | How many pieces are complete, playable and incomplete, and how many there are; all 0 without voices |
| `gaps` | Per voice, in how many pieces it is missing (`missingCount`: no part at all, or for a required voice less than its minimum), the most often missing first. `onlyGapCount` counts the pieces that would be playable with it: no other required voice is missing. `withoutOptions` marks a voice without an instrument, which no part can cover |
| `recommendations` | The voices worth getting parts for: up to three single voices and up to three pairs that would make the most pieces playable (`playableCount`: the pieces that lack no other required voice). A pair is left out when one of its voices does as much alone, and so is a voice without an instrument |
| `near-complete` | The pieces that lack exactly one required voice, with that voice, the otherwise best covered first; `voice` limits them to one voice, `page` / `size` page them |

## Ensemble members

Each ensemble has a **membership roster** — the seats of the [members](members.md) who play in it.

`GET /ensembles/{id}/members` · `POST /ensembles/{id}/members` · `PUT /ensembles/{id}/members/{memberId}` · `DELETE /ensembles/{id}/members/{memberId}`

| Field | Type | Notes |
|-------|------|-------|
| Member | Member reference | Required |
| Voice | EnsembleVoice reference | Optional — which voice/part the member fills |
| Instrument | Instrument reference | Optional — instrument played in this ensemble |
| Role | Enum | `MEMBER` (default) · `GUEST` · `SUBSTITUTE` · `CONDUCTOR` — per ensemble, so someone can be a member of one band and a substitute in another. With released-only reading on, a login whose seats are all `SUBSTITUTE` / `GUEST` reads only the parts for its seats' instruments, and no full score; such a seat needs an instrument, the server refuses it otherwise ([ADR-0021](../architecture/decisions/adr-0021-access-model.md)) |
| Preferred part | List of numbers (1–9) | Optional — which of the instrument's parts the member plays, best first: "2., sonst 3.". Chosen by clicking the numbers in that order; only for a seat with a voice or an instrument, and per seat. What it changes: [Preferred part](my-parts.md#preferred-part) |
| Active until | Date | Optional, inclusive: the last day the seat counts, e.g. a substitute's. Afterwards it gives no access to the music ([ADR-0021](../architecture/decisions/adr-0021-access-model.md)); the roster shows "bis …" / "beendet …". Per seat, not shared between a member's voice seats |

A member may have several seats in the same ensemble (one per voice, for players who double on multiple parts); these voice seats share one role: a new voice seat without an explicit role takes the role of the member's other voice seats, and changing the role of one voice seat changes the others. The seat without a voice (`voice_id IS NULL`, e.g. the conductor's) is unique per member per ensemble and keeps its own role. A member may be on the roster without a login (`userId = null`). For members with a login, their seats are the foundation for the [My Parts](my-parts.md) view and for what they may read: a seat counts while its member is `ACTIVE` and it hasn't ended.

When the member search filter contains text that matches no existing member, the Add Member dialog shows a **"Create member '…'"** button. Clicking it calls `POST /members` with the typed name, appends the new member to the local list, auto-selects them, and shows a success toast — no page navigation required. Persons matching the filter who have no member profile yet (e.g. a credited arranger) are offered as **"Make '…' a member"**, which gives that person the profile instead of creating a second one.

## Related

- [Search & Discovery](search-discovery.md) — filtering the sheet list by coverage status
- [Roadmap](../roadmap.md#coverage-rule-simulation--idea) — trying out coverage rules before saving them
