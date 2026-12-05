# Legacy data migration

This module converts a one-time export from the previous ("legacy") archive
system into JSON files the [`cli`](../cli) module can import into a fresh SAM
instance via REST. It exists to (re)populate both a real production instance
and disposable test environments from the same source data — see
[`../cli/README.md`](../cli/README.md) for the import commands themselves.

## Inputs

The legacy data is real archive/publisher data, not sample fixtures, so it is not in this
repo. Keep it in a private place of your own (a private repository, say) and point the
conversion at that folder — called `<data-dir>` below:

```bash
-Dsam.migration.dataDir=<data-dir>   # relative paths resolve against the migration module
```

Without the property the script looks in `migration/src/migration-data/` (gitignored, for a
local copy). It expects:

- `noten_mkn.json` — sheet music catalogue ("Noten"), converted by the script. It is the
  legacy table exported as JSON, **with hand corrections** to part names the parser could
  not read (spelling variants, typos); keep the untouched original export next to it, so
  the corrections can be told apart from the source.
- `ensemble_mkn.json` — an older ensemble definition (name and voices with their
  instrument options) in a format and with instrument IDs that no longer match SAM.
  Superseded by `ensemble-draft.json`.
- `publisher-mapping.json` (hand-maintained) — maps every legacy `verlag` value to a
  normalized publisher, or to a composer/arranger where the legacy value names a person.
  `confidence` and `note` only document the review. The conversion fails if a legacy value
  has no entry.
- `ensemble-draft.json` (hand-maintained) — an ensemble in the current `Ensemble` shape
  (`cli importEnsemble`), built from the standard part set the legacy "es fehlen" notes
  checked against and using the instrument IDs the conversion produces.

Neither export names people: the sheet catalogue has no composer or arranger, and there is
no member roster. Persons therefore come from sheets imported with a composer or arranger
name (or `cli importPerson`), and members are entered in the UI or imported with
`cli importMember`.

## Conversion: `DataConversion.shouldConvert()`

`src/test/java/.../DataConversion.java` is a JUnit test in name only — it is
really a one-off regeneration script, run manually whenever the source data
or the genre mapping changes:

```bash
./mvnw test -pl migration -am -Dtest=DataConversion -Dsurefire.failIfNoSpecifiedTests=false \
    -Dsam.migration.dataDir=<data-dir>
```

It reads `noten_mkn.json`, maps each legacy "art" (genre) value via
[`src/main/resources/legacy-genre-mapping.json`](src/main/resources/legacy-genre-mapping.json)
(see [`docs/genre-migration.md`](docs/genre-migration.md) for the human-readable
mapping table these two must be kept in sync with), applies `publisher-mapping.json`,
cleans the notes via `LegacyNotes` (literal `\r\n`/`<br>` become line breaks; the trailing
"es fehlen: …" list of missing parts is dropped, because coverage evaluation against the
ensemble derives it from the instrumentations), parses the `stimmen`
(instrumentation) string per sheet via `InstrumentationParser`, and writes one
JSON file per sheet/instrument to:

- `<data-dir>/data/sheets/*.json` — deserializes as `SheetMusic`
- `<data-dir>/data/instruments/*.json` — deserializes as `Instrument`

Rerunning the script first clears both output directories, so it always
regenerates a clean, consistent set of files — it is safe to run repeatedly.

The script refuses to write anything if a part cannot be parsed — it lists them — so no
part is dropped silently; extend `InstrumentationParser` (or its `PART_FALLBACKS` for
one-off wordings) or fix the export. Synonyms for one instrument ("Bass-Gitarre" and
"E-Bass", "Timpani" and "Pauken") are folded into one name by its `NAME_ALIASES`: SAM
can't merge two instruments once they are imported.

Sheets sharing title and publisher are merged into one (`DuplicateSheets`): most legacy
entries are one side of a double-sided sheet, so a piece a band owns on two such sheets
appears twice, once per copy. The merged sheet carries the parts of all copies and their
notes (each naming its back side); the script prints every merge. Copies that differ in
genre, style, tags, composer or arranger stop the conversion instead; a composer or
arranger only one copy names goes to the merged sheet. To merge copies the export lists
under different publishers, map both to the same publisher in `publisher-mapping.json`. Without the merge,
`cli import` — which matches on title and publisher — would keep only the first copy. A
proper link between the two sides of a sheet is a
[roadmap idea](../docs/roadmap.md#double-sided-sheets-printed-together-with--idea).

**Known, intentional gap:** legacy "art" values `new`, `Traditional`, and
`Moderato` have no genre mapping on purpose (per `genre-migration.md`'s
cleanup notes) — the 25 sheets carrying those values are exported with no
`genre`/`style`/tags. This is expected, not a bug.

## Importing into a fresh SAM instance

Order matters: sheets reference instruments by ID, and the server rejects an
instrumentation whose `instrumentId` doesn't exist yet
(`InstrumentationService` throws `EntityNotFoundException`). Always import
instruments first:

```bash
# 1. instruments
./mvnw package -pl cli -am
java -jar cli/target/quarkus-app/quarkus-run.jar importInstrument <data-dir>/data/instruments

# 2. ensemble (its voice options reference the instruments)
java -jar cli/target/quarkus-app/quarkus-run.jar importEnsemble <data-dir>/ensemble-draft.json

# 3. sheets (creates the sheet, then its instrumentations, per file)
java -jar cli/target/quarkus-app/quarkus-run.jar import <data-dir>/data/sheets
```

Point the CLI at the target server via
`quarkus.rest-client."sam-api".url`
(defaults to `http://localhost:8080/api`, see `cli/src/main/resources/application.properties`).
`cli` authenticates as the OIDC provider's `sam-cli` client (`music_librarian` role)
via client credentials — see "Authentication" below for how to point it at a
production provider.

Imports are an **additive sync** (see `cli/README.md`, "Import semantics"):
missing records are created, existing ones get the parts, tags, voices and
options they lack, and differing fields are only reported unless `--update` is
given; nothing is deleted. Rerunning an import after a partial failure
completes it. Files are validated locally (Jakarta Bean Validation) before
anything is sent, but server-side rules can still reject a record.

All commands accept `-d`/`--dry-run`: it compares the files with the target
read-only and prints what would be created, added or updated — run it before
an import into production.

## Reusing this for a disposable test environment

This mirrors how `docker-compose.keycloak.yml`'s `keycloak-configurator`
profile reseeds a fresh Keycloak realm: stand up an empty SAM + Postgres,
then run the two `cli` commands above against it. There is currently no
single script wiring this together — the module gap is tracked at
[`docs/roadmap.md`](../docs/roadmap.md)'s "Excel / CSV import" entry, which
notes the CLI path "already supports batch import via REST, but requires
technical setup."

## Exporting data back out

`cli export <dir>` writes every sheet as one `SheetMusic` JSON file — the
same shape `cli import` reads back in and the same shape this module's
`data/sheets/` output uses — so you can snapshot a running instance and
reimport it into a fresh one without touching this migration module at all:

```bash
java -jar cli/target/quarkus-app/quarkus-run.jar export ./snapshot
# optionally scope it: --query <text> matches the same full-text search as `list`
```

Instruments, persons, members, and ensembles have equivalent commands
(`exportInstrument`, `exportPerson`, `exportMember`, `exportEnsemble` and their `import*`
counterparts) — together they snapshot everything needed to seed a fresh
instance except collections and document files (see "Known gaps").

**Metadata only, by design** — documents/attachments are deliberately out of
scope (see "Known gaps" below). This mirrors `GET /sheets/{id}/export?format=JSON`
(`SheetExportService`), which is also round-trip compatible with `cli import`
for the same reason, but is per-sheet; `cli export` is the bulk equivalent.
The ZIP export format bundles the real attachment files, but flattens
sheet-level and every instrumentation's per-part attachments into one
`documents/` folder with only the filename as identification — there's no
manifest tying a file back to which instrumentation it belonged to, so it
isn't machine-reimportable today even though the bytes are there.

## Authentication

Every `*ResourceImpl` in `server` is `@Authenticated`, and write endpoints
additionally require the `music_librarian` or `admin` role. `cli`
authenticates as a dedicated confidential client, `sam-cli`, that holds the
`music_librarian` role: with Pocket ID as an API permission on `urn:sam:api`,
with Keycloak as a service-account realm role (see `keycloak/README.md`).
`quarkus-rest-client-oidc-filter` acquires a client-credentials token and
attaches it as a Bearer header to every `SamResources` call automatically
(`cli/src/main/resources/application.properties`); there's no manual login
step.

- **Provider**: `SAM_OIDC_PROVIDER`, `pocket-id` (default) or `keycloak`,
  the same setting `server` uses (see `cli/README.md`). With Pocket ID the
  token is requested for the API resource `urn:sam:api` and carries the role
  in `scp`; `server` routes it to its `m2m` tenant.
- **Dev** (`quarkus:dev` or plain `mvn test`): uses the dev provider
  (Pocket ID on `localhost:1411` with `sam-cli-dev-secret-0000`, or Keycloak
  on `localhost:8180/realms/sam` with `sam-cli-secret`, same convention as
  `sam-backend-secret`). Discovery and eager token
  acquisition are both disabled
  (`quarkus.oidc-client.discovery-enabled=false`,
  `.early-tokens-acquisition=false`), so nothing reaches out to the provider at
  CLI startup — only when a command actually calls the API (pure-logic
  tests never do, so they stay hermetic; a dry-run import does, read-only).
- **Prod**: override via `OIDC_SERVER_URL` (same variable `server` uses),
  `SAM_CLI_CLIENT_ID` (default `sam-cli`), and `SAM_CLI_CLIENT_SECRET`
  (required, no default). With Pocket ID, create the `sam-cli` client as in
  [production setup](../docs/architecture/production-setup.md); with Keycloak
  it and its service-account role are in `keycloak/prod/sam-realm.json`
  (dev: `keycloak/sam-realm.json` and `keycloak/configurator/sam/`, kept in
  sync per `keycloak/README.md`).

The claim the role travels in differs per provider: `scp` on Pocket ID (read by
`server`'s `m2m` tenant), `realm_access.roles` on Keycloak
(`server/src/main/resources/oidc/<provider>.properties`).

## Known gaps

- **`ensemble_mkn.json` is not converted** — import `ensemble-draft.json` with
  `cli importEnsemble` (after the instruments) instead. Persons, members and ensembles created in
  a running SAM instance round-trip via `cli exportPerson`/`importPerson`,
  `cli exportMember`/`importMember` and `cli exportEnsemble`/
  `importEnsemble` (ensembles include voices and instrument options;
  memberships and user links are environment-specific and excluded — re-link
  in the target). Instruments round-trip via `exportInstrument`/
  `importInstrument`. See `cli/README.md` for the full command table.
- **Collections** deliberately have no export/import: collection items
  reference sheets by UUID, which change when imported into another
  environment — a naive round-trip would silently produce broken collections.
- **Documents/attachments**: exported sheet JSON may include attachment
  *metadata* (filename, MIME type, checksum), but `cli import` ignores it and
  the actual files never move in either direction (see "Exporting data back
  out" above).
