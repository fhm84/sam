# Background Jobs and Time Zone

What SAM does without anyone clicking, and by which clock.

| Job | When | What it does | If it fails |
|---|---|---|---|
| Database migration (Flyway) | Every start | Brings the schema to this version | The server doesn't start ([rolling back](../updates-and-rollback.md#going-back)) |
| Coverage of all ensembles (`CoverageUpdates`) | Every start | Evaluates every piece for every ensemble, in the background | Logged; the next change or start makes up for it |
| History of erased members (`MemberAuditPurge`) | Every start, and after each deletion | Deletes the change history of profiles that no longer exist | Logged; the next start or night catches up |
| Coverage of one ensemble | After a change to its voices or their instruments | The same for one ensemble, one at a time | As above |
| Event log retention (`EventLogRetention`) | 03:15 | Deletes entries older than 12 months ([details](../../features/event-log.md#retention)) | Logged; the next night catches up |
| Member retention (`MemberRetention`) | 03:30 | Erases members who left over 12 months ago and old versions of profiles ([details](../../features/members.md#retention)) | Logged; the next night catches up |
| Virus scan of the stored files (`StoredFilesVirusScan`) | 01:30 on the 1st of each month, while the virus scan is on | Scans every stored file again; reports infected ones, deletes nothing ([details](../concepts/storage-and-deduplication.md#document-storage)) | Logged; the next month catches up, or an admin starts it by hand |

The coverage of a single piece isn't a background job: it is updated right after the change, before
the answer ([Coverage](../concepts/coverage.md)). The jobs at night run inside `sam-server`: if it
is down at that time, that run is skipped, and nothing is lost.

**On the host, not in SAM:** the backup (`sam-backup.timer`, 03:00) and the health check
(`sam-check.timer`, every 5 minutes), see [Production Setup](../production-setup.md). They follow the
host's time zone.

## Time zone

`sam-server` runs on the time zone of `SAM_TIME_ZONE` in `.env` (default `Europe/Berlin`;
`docker-compose.prod.yml` hands it on as `TZ`). It decides

- when a collection's `visibleFrom` / `visibleUntil` and a seat's last day start and end;
- when the nightly jobs run;
- the date on a programme, a GEMA list or merged parts.

The image itself runs on UTC, so without the setting (another compose file, or one from before
2027), all of this is one hour late in Germany in winter and two in summer. A misspelt name also
means UTC, without an error. To check: `docker compose -f docker-compose.prod.yml exec sam-server date`.

**Stored timestamps are in UTC** whatever the setting. When writing SQL for a column without a time zone, use
`now() AT TIME ZONE 'UTC'`: the driver hands the server's time zone to the database session, and
`now()` alone follows it (`CoverageSnapshotTimeZoneTest`).

## Related

- [Key flows](README.md) — what happens when someone does click
- [Risks & Technical Debt](../risks.md) — why there is only one `sam-server`
