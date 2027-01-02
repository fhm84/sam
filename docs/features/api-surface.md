# API Surface Summary

Business endpoints are under the `/api` base path. Ops/diagnostic endpoints
(`/q/*`) live on a separate, unauthenticated management port — see
[Monitoring](../../monitoring/CLAUDE.md) and
[ADR-0007](../architecture/decisions/adr-0007-management-interface.md).

| Resource | Base path | Notes |
|----------|-----------|-------|
| Sheets | `/api/sheets` | Each result of the list says when the piece was `lastPlayed`, `sortBy=lastPlayed` and `notPlayedSince` go by it ([filters and order](search-discovery.md#filter-dimensions)). Includes `/genres`, `/letters`, `/explore` (+ `/explore/surprise`), `/bulk-export` (POST, up to 200 sheets in one file); per sheet `/enrich`, `/coverage`, `/performances`, `/export`, `/tags`, `/favorite`, `/collections` |
| Instrumentations | `/api/sheets/{id}/instrumentations` | Sub-resource; `POST` returns the created part, `POST /bulk` creates several at once; `GET /suggestions` lists parts to take over: the usual ones, or with `?fromSheet=` / `?fromEnsemble=` those of another sheet or an ensemble |
| Sheet documents | `/api/sheets/{id}/documents` | Sub-resource |
| Instrumentation documents | `/api/sheets/{sid}/instrumentations/{iid}/documents` | Sub-resource |
| Global documents | `/api/documents` | Unlinked pool (`/unlinked`, newest first; `q` searches the file names, `sortBy` = `created`, `filename` or `size`), `/batch` download by attachment IDs (ZIP or merged PDF), `/assign` (link several documents to one sheet, its parts and new parts; all or none; one of the sheet's own files moves to its parts), `/{id}/link` (link, or move an attachment, also to another sheet; without a target, back to the unlinked pool), `/{id}/links` (link to several places of one sheet at once, moving none), `/{id}/classify`, `/{id}/apply`. With the virus scan on, every upload (here, on sheets, parts and text items) answers 422 for an infected file and 503 when it couldn't be scanned; `code` in the error body says which (`INFECTED_FILE` with the signature as `subject`, `SCAN_UNAVAILABLE`, `SCAN_INCOMPLETE`) |
| People | `/api/persons` | Name, years, IPI; writes for `music_librarian` / `admin`; a credited person or a member can't be deleted (409); `/{id}/credits` lists the sheets crediting the person; `POST /{id}/merge-into/{targetId}` merges a duplicate (librarian / admin) |
| Members | `/api/members` | Contact details, linked login, last invite time, onboarding state and full archive access only for `music_librarian` / `admin`; `DELETE` erases the profile, seats and their audit history |
| Instruments | `/api/instruments` | `DELETE` refuses with 409, naming the uses, while parts, voice options, ensemble seats or members' instruments still use the instrument, or an active share link is limited to it |
| Sheet collections | `/api/sheet-collections` | `?writable=true` lists only those the caller may change, `?archived=true` the archived ones instead of the others. Including `/items` sub-resource, `/{id}/copy` (POST), `/{id}/archive` (POST archives, DELETE brings back), `/{id}/running-order` (clock times), `/{id}/toc` (PDF), `/{id}/gema-setlist` (xlsx), `/gema-setlists?from=…&to=…&ensemble=…` (ZIP with one per concert; 204 without a concert), `/{id}/export`, `/{id}/my-parts` (the caller's own parts: the preferred ones, or all with `?allOwnParts=true`, optionally with stand-in parts, in a `format` of `/parts-formats`: ZIP, merged PDF, forScore setlist, ZIP for MobileSheets; 204 when none has a file, 400 for an unknown format), `/{id}/instruments` (instruments with parts, for share links), and `/{id}/ai/suggest-items` (AI setlist assistant) |
| Booklets | `/api/booklets` | Planned: only the contract in the `api` module exists, requests answer 404 ([roadmap](../roadmap.md#booklets--planned)) |
| Collection items | `/api/sheet-collections/{id}/items` | Sub-resource; including `/bulk` (POST, up to 200 sheets at once) and `/{itemId}/ai/draft-text` (AI programme-text drafting) |
| Ensembles | `/api/ensembles` | Including `/coverage/compute`, `/coverage/status` and the [coverage reports](ensembles-coverage.md#coverage-reports) `/coverage/counts`, `/coverage/gaps`, `/coverage/recommendations`, `/coverage/near-complete` |
| Ensemble voices | `/api/ensembles/{id}/voices` | Sub-resource |
| Voice options | `/api/ensembles/{id}/voices/{vid}/options` | Sub-resource |
| Ensemble members | `/api/ensembles/{id}/members` | Sub-resource |
| Shares | `/api/shares` | Authenticated share management (create, list, revoke) |
| Public share | `/api/public/shares/{token}` | Unauthenticated; token-validated (`/download`, `/toc`, `/download/{instrumentationId}`, `/sheet/{attachmentId}`) — see [Shares](shares.md) |
| Branding | `/api/public/branding`, `/api/public/branding/logo` | Unauthenticated; the band's name and logo version, and the logo file — see [Band Branding](branding.md) |
| Admin virus scan of the stored files | `/api/admin/antivirus/stored-files` | `admin` only; `POST` starts scanning every stored file in the background (409 while the virus scan is off; a running scan goes on), `GET` says how far it is and lists infected files with the pieces, parts and collections they are used in, and files without a result (read-only) |
| Admin storage | `/api/admin/storage/integrity-check` | `admin` only; `POST` re-hashes every stored file and reports damaged, missing, orphaned and leftover temp files (read-only) |
| Admin access | `/api/admin/access` | `admin` only; whether released-only reading is on (`releasedOnly`), shown on the Configuration page |
| Admin virus scan | `/api/admin/antivirus` | `admin` only; whether uploads are scanned, whether ClamAV answers, its version and the date of its signatures; shown on the Configuration page |
| Admin users | `/api/admin/users` | `admin` only; user search for member–account linking through the OIDC provider (Pocket ID or Keycloak); `/directory` tells whether search is available (501 without a Pocket ID API key) |
| Inbox | `/api/home/inbox-stats`, `/api/home/activity` | Read-only; librarian and admin, for the [start page](ui-personalisation.md#inbox) |
| Event log | `/api/event-logs` | Read-only; `admin` only |
| My parts | `/api/me/parts` | Authenticated; paginated sheets for the calling user's instruments, with the [preferred part](my-parts.md#preferred-part) of each |
| My activity | `/api/me/event-logs` | Authenticated; paginated, the caller's own event-log entries (never share-link or other users' entries) |
| My collections | `/api/me/collections`, `/next-concert` | Authenticated; the collections released to the ensembles of the caller's active seats, inside their visibility window, for the home page ([UI & Personalisation](ui-personalisation.md#home-page)). `/next-concert`: the soonest dated setlist with its length and, for those who manage it, its coverage; `204` without one ([Next concert](ui-personalisation.md#next-concert)) |
| My access | `/api/me/access` | Authenticated; whether the caller reads the whole archive and has an active seat ([ADR-0021](../architecture/decisions/adr-0021-access-model.md)), for the UI's empty states, plus their own and stand-in instrument IDs for highlighting parts |
| My member data | `/api/me/member` | Authenticated; the caller's own member profile with personal data and seats (404 without a linked member) |
| App info | `/q/info` | Unauthenticated; management port (`:9000`), not `/api`. Git branch/commit, build timestamp, Quarkus/Java/OS versions |
| Metrics | `/q/metrics` | Unauthenticated; management port (`:9000`), not `/api`. Prometheus scrape endpoint |
| Health | `/q/health`, `/q/health/ready`, `/q/health/live`, `/q/health/well` | Unauthenticated; management port (`:9000`), not `/api`. Readiness: database and storage; used by the prod compose healthcheck ([ADR-0013](../architecture/decisions/adr-0013-readiness-gates-startup.md)). Wellness: the virus scan; used by the alert check |

## Access control

All `/api/*` endpoints require authentication (valid OIDC bearer token), except the public share
endpoints under `/api/public/shares/` (`@PermitAll`, token validated manually in
`PublicShareResourceImpl`), the band's branding under `/api/public/branding` and
`/api/oidc-config.json`. Write operations (POST, PUT, DELETE) on archive data additionally
require the `music_librarian` or `admin` role; exceptions are share management
(`/api/shares`, scoped to the caller's own shares — see [Shares](shares.md) for who may create
links) and personal favourites (`POST`/`DELETE /api/sheets/{id}/favorite`: any login, for the
sheets it may read; removing is idempotent and answers 204 also for an unknown sheet). Read operations (GET) are open to any authenticated user unless the table below says
otherwise. With released-only reading on (`SAM_ACCESS_RELEASED_ONLY`, off until go-live), the
music is scoped by the caller's ensemble seats as well
([ADR-0021](../architecture/decisions/adr-0021-access-model.md)): sheets and everything under
them through `SheetAccessPolicy`, collections through `CollectionReader`; what they hide
answers 404. Role enforcement uses
`@RolesAllowed` on the JAX-RS implementation classes (favourites are personal, so any login marks its own for the sheets it may read); the API interface definitions remain
role-free to stay usable as a REST client in the CLI module.

### Page size

List endpoints take `page` and `size` (default 10). Any login may ask for up to 500 entries per
page. Larger pages and `size=-1` ("no paging", everything in one response) are for music
librarians and admins only: their exports and the `cli` read whole lists in one call. Anyone else
gets HTTP 400 (`PageSizeLimitFilter`), so one request can't make the server load an entire table.

### Read access by role

**Decided in [#130](https://github.com/fhm84/sam/issues/130) (2026-10-24); the Follow-up column names the issue that enforces a row.**
The rule of thumb: every login reads the music (sheets, parts, collections, ensembles, its
own data) — with released-only reading on, only what is released to its ensembles (whole
archive for librarian, admin, conductors and members with full archive access; nothing but
its own data without an active seat); the music librarian also sees the working areas and
other people's personal data; only the admin sees accounts and the event log. "Any" means any authenticated user.
Endpoints not listed (writes) keep their `@RolesAllowed` as today, except the personal favourites above. The collection, collection item, share and coverage-compute writes also admit the derived role `conductor`, limited to the conductor's ensembles (403 otherwise). `ReadAccessTest` pins the read rows: it finds every GET endpoint by reflection and fails for one without an entry.

| Endpoint (GET unless noted) | Today | Decided | Follow-up |
|---|---|---|---|
| `/sheets`, `/sheets/{id}`, `/genres`, `/letters`, `/tags`, `/explore`, `/explore/surprise`, `/{id}/coverage`, `/{id}/collections`, `/{id}/performances`, `/{id}/export`, `/bulk-export` (POST; leaves out what the caller doesn't read) | any | any; with released-only reading on, members only the sheets released to their ensemble (404 otherwise) | |
| `/sheets/{id}/instrumentations`, `…/{iid}` | any | any, for a sheet the caller reads; a part only under its own sheet (404 otherwise); with released-only reading on, substitutes and guests (only `SUBSTITUTE` / `GUEST` seats) only their seats' instruments' parts, here, in `/sheets`, `/sheets/{id}`, `/explore`, `/me/parts` and the exports (others left out or 404); for them `/sheets/{id}/coverage` and the coverage summaries carry no per-voice details, and `partCount` and `hasIssues` look only at their parts | done |
| `/sheets/{id}/instrumentations/suggestions` (parts to take over; counts over the whole archive) | librarian + admin | librarian + admin | done |
| Sheet and instrumentation `…/documents`, `/documents/{id}`, `/documents/batch` (GET and POST by IDs) | any | any — musicians need their parts; by attachment ID (`/documents/{id}`, `/documents/batch`): a sheet's or part's only for who reads the sheet, a collection text item's only for who may see the collection, one linked to neither only with the whole archive (404, left out of a batch); substitutes and guests not another instrument's part, no full score, and of the sheet's own documents only `AUDIO`, `LYRICS`, `COVER`, `PROGRAM_NOTE`, `ANNOTATIONS`, `EXTERNAL_LINK`; `/documents/{id}` with a bare document ID (the upload inbox) librarian + admin; `?preview=true` serves the same file without a `DOCUMENT_DOWNLOAD` entry in the event log | done |
| `/documents` without sheet context (always empty) | any | any | |
| `/documents/unlinked` (upload inbox, not yet reviewed) | librarian + admin | librarian + admin | done |
| `/members`, `/members/{id}` | any | any (with released-only reading on, everyone but librarian and admin only the members of their own ensembles, 404 otherwise); `contact` (email, mobile, notes), `lastInviteSentAt`, `onboarding`, `userId` and `fullArchiveAccess` only for librarian + admin (sheets' `composer` / `arranger` are persons and carry no personal data) | done |
| `/ensembles/{id}/members` | any | any (with released-only reading on, everyone but librarian and admin only their own ensembles' rosters, 404 otherwise); the nested `member` stripped as above | done |
| `/instruments`, `/instruments/{id}` | any | any | |
| `/ensembles`, `/ensembles/{id}`, `/voices`, `/voices/{vid}/options`, `/coverage/status` | any | any | |
| `/ensembles/{id}/coverage/counts`, `/gaps`, `/recommendations`, `/near-complete` | librarian + admin + conductors of the ensemble | librarian + admin + conductors of the ensemble | done |
| `/sheet-collections`, `/{id}`, `/{id}/items`, `/{id}/running-order`, `/{id}/toc`, `/{id}/export`, `/{id}/my-parts`, `/parts-formats` (the same list for everyone) | any | any, filtered by `visibility`: `WHOLE_ENSEMBLE` (released) any, or with released-only reading on the members of its ensemble (within its visibility window, if set) plus librarian, admin, conductors and full archive access; `ADMINS_ONLY` (not released) librarian + admin + conductors of its ensemble; `PRIVATE` creator + admin (+ librarians if no creator is recorded); a hidden one answers 404, also to writes; also filters a sheet's `/collections` | done |
| `/sheet-collections/{id}/gema-setlist`, `/sheet-collections/gema-setlists` (GEMA report) | librarian + admin | librarian + admin | done |
| `/sheet-collections/{id}/instruments` (choice for instrument-limited share links) | librarian + admin + conductors | librarian + admin + conductors, if they see the collection | done |
| `/shares` | own shares | own shares | |
| `/shares/all`; `DELETE /shares/{id}` of someone else's link | admin | admin | done |
| `/me/parts` | own | own; with released-only reading on, only released sheets | |
| `/me/member` | own | own | |
| `/me/access` | own | own | |
| `/me/collections` | own | own | done |
| `/me/collections/next-concert` | own ensembles, else any for librarian + admin | own ensembles, else any for librarian + admin; not released ones only for those who see them; never a private draft | done |
| `/me/event-logs` | own | own | done |
| `/home/inbox-stats`, `/home/activity` | librarian + admin | librarian + admin | done |
| `/event-logs` | admin | admin | done |
| `/admin/access` | admin | admin | |
| `/admin/antivirus` | admin | admin | |
| `/admin/antivirus/stored-files` | admin | admin | |
| `/admin/users` | admin | admin | |
| `/admin/storage/integrity-check` | admin | admin | |
| `/oidc-config.json`, `/public/shares/{token}/…`, `/public/branding` | public | public | |

UI routes, enforced by `roleGuard` and the menu's `roles` (sheet create/edit forms count as librarian + admin):

| Route | Who |
|---|---|
| `sheets`, `explore`, `collections`, `my-parts`, `shares`, `members`, `persons` | any with music access (`musicGuard`): with released-only reading on, a login without an active seat and without the whole archive goes home instead. The menu leaves out the archive browser (`sheets`, `explore`) for those who don't read the whole archive, and `shares` for everyone but librarian, admin and conductors |
| `user/preferences`, `user/my-data`, `user/my-activity` | any |
| `uploads`, `admin/ensembles`, `admin/instruments` | librarian + admin |
| `admin/configuration`, `admin/event-logs` | admin |

Also unauthenticated, outside `/api/*`:
- `/q/*` (management port `:9000`) — `/q/info`, `/q/metrics` and `/q/health`; see [Security concept](../architecture/concepts/security.md) and [ADR-0007](../architecture/decisions/adr-0007-management-interface.md) for the rationale.

## Related

- [API Design concept](../architecture/concepts/api-design.md) — sub-resource pattern, shared interfaces
- [Security concept](../architecture/concepts/security.md) — roles and enforcement details
