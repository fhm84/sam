# Access Control (read path)

How the server decides what a caller reads: the code behind the
[access model](../decisions/adr-0021-access-model.md) (who reads what:
[Stakeholders §6](../../stakeholders.md#6-access-control-model)). Login, roles and the share-link
path are in [Security](security.md).

## The pieces

```mermaid
flowchart LR
    req["Request<br/>(*ResourceImpl, @Authenticated)"] --> svc["Service<br/>requireReadable / requireVisible"]
    ctx["AccessContext<br/>roles, active seats, today<br/>(once per request)"]
    svc --> pol["SheetAccessPolicy · MemberAccessPolicy<br/>CollectionReader (SheetCollectionService)"]
    pol --> ctx
    pol --> rd["SheetReader · MemberReader · CollectionReader<br/>the rule as JPQL, SQL and Java"]
    svc --> repo["Repository<br/>query + reader condition"]
    rd --> repo
    repo --> out["SheetService.forCaller<br/>favourites marked, parts limited"]
    out --> res["Response<br/>hidden = 404"]
```

- **`AccessContext`** (`security`, `@RequestScoped`): who the caller is for the music. The login
  provider's roles (`isAdmin()`, `writesEverything()`), and the active seats of the member linked
  to the login (`ensembleIds()`, `conductorOf()`, `ownInstrumentIds()`, `standInInstrumentIds()`,
  `isOnlySubstitute()`, full archive flag). Seats are read once, against one `today()` per
  request. `ConductorRoleAugmentor` derives the `conductor` role from an active `CONDUCTOR` seat
  for `@RolesAllowed`; the services then check the ensemble (`managesEnsemble(..)`).
- **Policies** turn the context into a reader: `SheetAccessPolicy.reader()` and
  `MemberAccessPolicy.reader()`; collections build their `CollectionReader` in
  `SheetCollectionService`. Personal data has its own check (`PersonalDataAccess`, used by
  `MemberMapper`).
- **Readers** are records that state one rule in every form a query needs: `condition(..)` (JPQL),
  `sqlCondition(..)` (native SQL, for full-text search, random pick and tag cloud) and the Java
  form (`maySee`, `readsPart`, `readsDocument`, `limit(..)`). "Released to an ensemble, inside its
  visibility window" is written once, `CollectionReader.releasedWithin(..)`, for both the
  collection and the sheet rule; `SheetReaderTest` checks that the JPQL and SQL forms return the
  same sheets. `CollectionReader.condition(..)` is valid in both languages; the sheet search uses it
  through `Performances` ("not played since"), which `SheetLastPlayedTest` checks for every tier.
- **Repositories** put the reader's condition into every query (`QueryConditions.and/where`); a
  query anywhere else fails `ArchitectureTest.queriesOnlyInRepositories`.
- **`SheetService.forCaller(..)`** prepares every sheet that goes out: the caller's favourites
  marked, and for substitutes and guests the parts and documents they don't read left out
  (`SheetReader.limit`). Collection items and My Parts strip part documents with
  `SheetReader.limit(Instrumentation)`.

## Rules of the read path

- **Hidden answers 404**, as if it didn't exist; a role that's missing answers 403. A document is
  checked against its own sheet, not the one in the URL, and before the ETag answers 304.
- **Released-only reading is a switch** (`sam.access.released-only`, `SAM_ACCESS_RELEASED_ONLY`).
  Off, `SheetAccessPolicy` and `MemberAccessPolicy` return readers that read everything; members
  and substitutes are limited only when it is on. The Configuration page shows the admin its state,
  with a warning while it is off (`GET /api/admin/access`).
- **Without a request** (startup, background jobs) there is no caller: the policies fail rather
  than guess, and a job that needs everything says so with `SheetReader.WHOLE_ARCHIVE` /
  `MemberReader.ALL`, which only the policies use otherwise. Personal data and favourites answer
  as if for no user.
- **Shares don't come through here**: a share token names what it reads
  (`PublicShareResourceImpl`, `ShareService`), see [Shares](../../features/shares.md).
- **The UI only mirrors it**: `MyAccessService` loads `/api/me/access` to hide what a user can't
  use (`noMusic()`, `showsArchive()`, `managesCollections()`, own and stand-in instruments). The
  server enforces everything on its own; see `ui/src/main/webui/ARCHITECTURE.md`.

## Adding a read endpoint

1. Put the query in a repository method that takes the reader (`SheetReader`,
   `CollectionReader`, `MemberReader`) and adds its condition, JPQL or SQL.
2. In the service, check a single item first (`SheetService.requireReadable`,
   `SheetCollectionService.requireVisible`, `MemberService.requireVisible`): 404 when hidden.
3. Hand sheets out through `SheetService.forCaller(..)`; parts and documents through
   `SheetReader.limit(..)` / `readsDocument(..)`.
4. Add the endpoint to `ReadAccessTest` (it fails for a GET endpoint without an entry), and a
   data-level test with released-only reading on (`ReleasedOnlyReadTest` profile): a member, a
   substitute, someone without a seat.

## Guards

| Guard | Checks |
|---|---|
| `ReadAccessTest` | every GET endpoint has an entry saying who may call it, and answers that way |
| `RoleEnforcementTest` | every role-restricted write answers 403 without the role |
| `SheetAccessPolicyTest`, `SheetReaderTest`, `CollectionReaderTest` | which sheets and collections each tier reads; JPQL and SQL forms agree; parameter names don't clash |
| `ReleasedOnlyWalkthroughTest` | with the switch on, a member, a substitute and a conductor get from the start page to their part and its file; a login without a seat gets empty answers |
| `SubstitutePartsTest`, `OwnPartsTest`, `MyCollectionsTest` | substitutes' parts and documents; own and stand-in parts; the member home |
| `ArchitectureTest` | queries only in repositories; sheets out through `forCaller`; only the policies read everything; role checks and request-context checks only in `security` |

## Related

- [ADR-0021](../decisions/adr-0021-access-model.md) — the decision and the details decided along the way
- [Security](security.md) — login, roles, share links, personal data
- [API Surface](../../features/api-surface.md#read-access-by-role) — who may call which endpoint
- [Quality & Security Checks](quality-checks.md) — where the guards run
