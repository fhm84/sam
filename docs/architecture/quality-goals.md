# Quality Goals

What SAM should be good at, most important first. When two goals pull in different directions, the
upper one wins. They come from what the [stakeholders](../stakeholders.md) need.

| # | Goal | For | How SAM gets there |
|---|---|---|---|
| 1 | **Findability** | Librarian, conductor, musician | Full-text, fuzzy and phonetic [search](concepts/search.md); a physical location on each part |
| 2 | **Playability assessment** | Conductor | [Coverage](concepts/coverage.md) of each piece by the ensemble's voices |
| 3 | **Archive integrity** | Librarian, admin | [Deduplication](concepts/storage-and-deduplication.md), condition of the parts, [backups](production-setup.md#5-backups-a-second-machine-pulls-from-the-server) |
| 4 | **Protection of the music and personal data** | Everyone, the club | [Access control](concepts/access-control.md), released-only reading, [retention periods](../privacy.md) |
| 5 | **Low friction for archiving** | Librarian | AI and file names suggest, the librarian confirms |
| 6 | **Traceability** | Librarian, admin | [Change history and event log](concepts/audit.md) |
| 7 | **Simple to run** | Operator | One small server, one compose file, scripts for backup and alerts |
| 8 | **Extensibility** | Contributors | [API first](concepts/api-design.md), pluggable storage and [export formats](concepts/sheet-music-app-formats.md) |

## What that means in practice

| Goal | Situation | Expected |
|---|---|---|
| 1 | Someone types a title with a typo | The piece is still found if the title is similar enough (0.35) |
| 2 | A part is added to a piece | Its coverage is right for every ensemble as soon as the save is answered |
| 3 | Someone enters a piece the archive already has | Refused, naming the piece |
| 3 | The server's disk dies | At most about a day of work is lost (nightly backup, if the second machine pulls it) |
| 4 | A member opens a piece that isn't released to them, with released-only reading on | 404, as if it didn't exist; every read endpoint is covered by `ReadAccessTest` |
| 4 | A login is deleted at Pocket ID | No access within about 1.5 minutes |
| 5 | Scans named "Horn 2 in F.pdf" are assigned to a piece | The part is already suggested; nothing is saved without a confirmation |
| 6 | A piece's data is suddenly wrong | The history says which login changed it and when, and keeps the old values |
| 7 | The app stops working | The operator is notified within about 15 minutes, if [alerts](production-setup.md#6-logs-and-alerts) are set up |
| 7 | SAM runs on a server with 8 GB of memory | Everything fits, including the login provider |
| 8 | A contributor adds an export format for a sheet music app | One new class |

**No goal yet for speed:** response times and the number of simultaneous users have not been
measured ([risks](risks.md)).

## Related

- [Constraints and Solution Strategy](constraints-and-strategy.md) — what is fixed, and the main choices
- [Quality & Security Checks](concepts/quality-checks.md) — what is checked automatically
