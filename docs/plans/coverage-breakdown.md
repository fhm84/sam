# Plan: Coverage Breakdown Enhancements

Roadmap: [Coverage breakdown enhancements](../roadmap.md#coverage-breakdown-enhancements--planned)
· Tracking issue: [#166](https://github.com/fhm84/sam/issues/166) (milestone [Everyday use](https://github.com/fhm84/sam/milestone/2))
· Feature: [Ensembles & coverage](../features/ensembles-coverage.md)
· Concept: [Coverage evaluation](../architecture/concepts/coverage.md)
· Design: prototype board "Sheets · Coverage breakdown"

**Why:** the coverage engine already computes good scores, but the design (`Coverage
Breakdown`) shows richer annotations and two aggregate views that don't exist yet.

## Tasks

| # | Task | Status |
|---|------|--------|
| 1 | **Condition/substitute annotations**: name `substituteFactor`, `notationFactor` and `condition` on each part that covers a voice (`VoiceMatch`; a voice can have several). The condition is only information: the engine never had a penalty for it. | [#167](https://github.com/fhm84/sam/issues/167) |
| 2 | **Multi-ensemble view**: make `ensemble` optional on `GET /sheets/{id}/coverage`, which returns a list: all ensembles when omitted (side-by-side panel). | [#168](https://github.com/fhm84/sam/issues/168) |
| 3 | **Ensemble gap report**: `GET /ensembles/{id}/coverage/gaps`, the per-voice count of sheets missing that voice, sorted by prevalence. Shared with the [home dashboard](../roadmap.md#home-dashboard--done). | [#169](https://github.com/fhm84/sam/issues/169) |
| 4 | **Recommendations**: which 1–2 voices, if added, would move the most sheets from INCOMPLETE to PLAYABLE. `GET /ensembles/{id}/coverage/recommendations`: the best single voices and the best pairs. | [#170](https://github.com/fhm84/sam/issues/170) |
| 5 | **Angular**: penalty labels, multi-ensemble panel and recommendations in the sheet detail coverage view. | [#171](https://github.com/fhm84/sam/issues/171) |

## Key files

- `api/src/main/java/de/halbmann/sam/api/entity/ensembles/VoiceCoverageDetail.java`
- `api/src/main/java/de/halbmann/sam/api/boundary/SheetsResource.java`, `EnsemblesResource.java`
- `server/src/main/java/de/halbmann/sam/business/ensembles/controller/` (`CoverageEvaluationService`, `CoverageSnapshotService`)
- `ui/src/main/webui/src/app/features/sheets/` (`sheet-coverage-voices/`, `sheet-detail.*`)
