# ADR-0022: Export formats for "my parts" are classes behind one interface, added at build time

**Status:** accepted

## Context

Musicians take their parts of a setlist along on a tablet, in a sheet music app. Every app
can import a PDF, and "my parts as one PDF" has a bookmark per piece for that. Some apps also
document an open setlist format: with it the pieces arrive as single scores in a setlist
instead of one long document. Which app matters differs from band to band, and SAM is an open
project: somebody who uses an app should be able to add its format without knowing the rest
of the server.

Today the two formats (ZIP, merged PDF) are branches in one service, and their names an enum
in the `api` module. The files a caller may read are picked in the same method, so every new
format would be written next to the access rules ([ADR-0021](adr-0021-access-model.md)).

## Decision

- **One interface, `PartsExporter`,** in `business/downloads/exporter/`. Each format is one
  CDI bean that implements it, ZIP and merged PDF included.
- **Exporters get plain values, already filtered.** The service picks the parts the caller
  reads and hands over names, positions and a way to open each file. An exporter sees no
  entities, repositories or roles; an ArchUnit rule keeps it so.
- **A format is named by a string id,** not an enum: a new one changes neither the `api`
  module nor the UI, which asks the server for the list.
- **Formats are added by pull request, at build time.** No JARs dropped in at runtime: Quarkus
  fixes its beans when it is built, and foreign code in the server would need a stable API,
  versioning and trust we don't want to maintain.
- **Only documented, open formats.** No reverse-engineered backup or library files.
- **Download only.** No live sync with the apps and no annotations coming back: sync needs a
  second kind of credential next to OIDC, and each app stores annotations in its own way.

## Consequences

- A contributor writes one class and its test; access is right without them doing anything.
- A format can ship without anybody in the project owning the app. It is marked experimental
  until somebody confirms it on a device.
- An operator who wants a private format has to build their own image.
- The interface covers the caller's parts of a collection. The export of a whole collection
  (JSON / CSV / ZIP) is a data exchange with the `cli` and keeps its own enum.

How to add a format: [Add your sheet music app](../concepts/sheet-music-app-formats.md).
Task breakdown: [Sheet music app export](../../plans/sheet-music-app-export.md).
