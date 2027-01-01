# Ensembles & Coverage Evaluation

SAM models ensembles as **Besetzungsrahmen** for amateur bands – focusing on playability rather than perfect theoretical coverage.

Coverage is always computed from the current data; stored snapshots (below) are only a hint for lists and filters, never the source of truth. The rules are data (voices, options, factors), not code. And an explainable result beats a more precise one: every score comes with a per-voice explanation.

- **Ensemble definitions**
  Define named ensembles as collections of instrument groups (e.g. Trumpets, Saxophones, Tenorhorns), independent of piece-specific musical roles.

- **Ensemble voices**
  Each voice represents an instrument group and defines:
    - `required` — whether the group is mandatory for playability
    - `minCount` — minimum number of parts required to be playable
    - `targetCount` — ideal number of parts for good balance
    - `weight` — musical importance of the group
    - one or more `VoiceOption` entries (PRIMARY / ALTERNATE / FALLBACK), each specifying an instrument and a `factor` (1.0 = ideal, < 1.0 = substitute quality)
    - **A voice without options cannot be matched by any instrumentation**

- **Instrument matching (`MatchingService`)**
  A voice option matches an instrumentation only when the instrument IDs are identical (exact match). No automatic transposition or alias fallback — substitution must be modelled explicitly via ALTERNATE/FALLBACK options.
  Two secondary modifiers can reduce the score below 1.0:
    - *Clef factor* (0.7 for non-transposing instruments when a specific clef is set)
    - *Notation-type factor* (0.8 for percussion notation, 0.7 for tablature/graphic)
    - Scores below 0.3 are treated as no match.

- **Coverage evaluation**
  Voices are processed in priority order — required voices first, then by weight descending — so that the most important seats get first pick of available instrumentations. Each sheet instrumentation is claimed by at most one voice (greedy allocation).

  Per voice:
  ```
  effectiveCount = Σ (matchScore × option.factor)   for each claimed instrumentation
  normalized     = min(effectiveCount / targetCount, 1.0)
  countScore     = baseScore + (1 − baseScore) × normalized
  ```
  where `baseScore` (default **0.7**, configurable via `sam.coverage.base-score`) ensures any positive match immediately scores at least 70% of the voice’s contribution.

  The condition of the printed copy (`GOOD`, `WORN`, `DAMAGED`, `LOST`) is named with the part but changes no score: coverage answers whether the parts exist for the line-up, and a worn or lost copy can often be printed again from its scan.

  Overall:
  ```
  coverageScore = Σ(countScore × voice.weight) / Σ(voice.weight)
  ```

  A required voice with `effectiveCount < minCount` marks the piece as not playable and contributes 0 to the score regardless of partial matches.

- **Status classification**

  | Status | Condition |
  |--------|-----------|
  | `INCOMPLETE` | One or more required voices are missing |
  | `PLAYABLE` | All required voices covered; `coverageScore < 0.85` |
  | `COMPLETE` | All required voices covered; `coverageScore ≥ 0.85` |

- **Coverage snapshots**
  The results are stored as `CoverageSnapshot` records (one per ensemble × sheet pair, upserted), so lists, filters and the setlist assistant don't evaluate on every request. They follow every change by themselves ([ADR-0023](../decisions/adr-0023-automatic-coverage.md)):

  | Change | Evaluated again | When |
  |--------|-----------------|------|
  | New sheet; part added, changed or deleted | that sheet for all ensembles | right after the commit, before the request is answered |
  | Voice or voice option added, changed or deleted | all sheets for that ensemble | in the background |
  | Instrument changed (its transposition counts in the matching) | all sheets for the ensembles with a voice for it | in the background |
  | Server start | everything | in the background; makes up for an update that failed, and applies a changed `sam.coverage.base-score` |

  The changing service only fires an event (`SheetPartsChanged`, `InstrumentChanged`, `EnsembleVoicesChanged`); `CoverageUpdates` observes them. An update that fails is logged and doesn't undo the change. An ensemble without voices has no snapshots. `POST /api/ensembles/{id}/coverage/compute` rebuilds one ensemble by hand; normal use doesn't need it.

- **Coverage details**
  Evaluation results include a per-voice breakdown with effective part count, normalised score, and the parts that cover the voice (`VoiceMatch`: part ID, instrument, part label, option type, the two factors that make up its count, and the condition of the printed copy). The server sends no texts; the UI words them in the user's language.

## Related

- [Data Model](../data-model.md) — ensemble/voice/option entities
- [Ensembles & Coverage feature](../../features/ensembles-coverage.md) — user-facing behaviour
- [ADR-0023](../decisions/adr-0023-automatic-coverage.md) — why snapshots are recomputed after each change
