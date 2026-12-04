# Building Blocks

SAM is a multi-module Maven project (`de.halbmann:sam`). Each module has a clear responsibility:

```
sam (parent)
 +-- api            Contracts: JAX-RS interfaces, DTOs, enums
 +-- core           Shared business logic (exceptions, utilities)
 +-- storage        Storage abstraction
 |    +-- storage-sdk     SPI (FileSystemProvider, FileSystemWrapper)
 |    +-- storage-local   Local filesystem implementation
 |    +-- storage-s3      AWS S3 implementation
 +-- server         Quarkus runtime: REST impls, JPA entities, services
 +-- ui             Angular frontend (served via Quarkus Quinoa)
 +-- cli            PicoCLI batch import/export tool (REST client)
 +-- migration      Legacy-data conversion for the cli import tool
```

## Module Dependencies

```mermaid
flowchart LR
    cli --> api
    migration --> api
    ui -. "generated TypeScript types" .-> api
    server --> api
    server --> core
    server --> local[storage-local]
    server --> s3[storage-s3]
    core --> sdk[storage-sdk]
    local --> sdk
    s3 --> sdk
```

- **api** defines the contract. No runtime dependencies.
- **server** implements everything. Only module with JPA, Hibernate, Flyway, LangChain4j.
- **cli** consumes the same `api` interfaces as a MicroProfile REST Client.
- **migration** depends only on `api` (for the DTOs it converts legacy data into) — its output is consumed by `cli`, not the other way around.
- **ui** receives auto-generated TypeScript types from `api` DTOs via `typescript-generator-maven-plugin`.
- **core** holds framework-free helpers (fingerprinting, hashing, text normalisation, exceptions); its `storage-sdk` dependency is declared in the POM but not used in code yet.

## Inside the Server

The `server` module is layered per domain area: `business/<area>/` (sheets, collections,
documents, ensembles, instruments, members, persons, shares, eventlog) has `boundary/`
for Panache repositories, `controller/` for services and MapStruct mappers, and `entity/`
for the Hibernate entities. `business/myparts/` is a single service on top of the others, and
`business/shared/` holds what every area uses: the `EntityRepository` / `UuidRepository`
base interfaces (`require(id)` = find or 404, `findInOrder`, paging via `Paging`), the base
entities, `FilenameUtils` and the delete events. The REST layer and the cross-cutting packages
sit around it:

```mermaid
flowchart TB
    clients["UI / CLI / share link"] -->|"REST /api"| rest
    subgraph server
        rest["api/impl<br/>*ResourceImpl, implements the api interfaces"]
        security["security<br/>roles, AccessContext, access policies"]
        services["business/*/controller<br/>services, MapStruct mappers"]
        ai["classification · enrichment · assistant<br/>boundary = LangChain4j AI services"]
        repos["business/*/boundary<br/>Panache repositories, access readers"]
        entities["business/*/entity<br/>Hibernate entities, Envers"]
        rest --> security
        rest --> services
        rest -. "never (ArchitectureTest)" .-> repos
        rest --> ai
        ai --> services
        services --> security
        services --> repos
        repos --> entities
    end
    services --> storage["storage-sdk<br/>local filesystem or S3"]
    entities --> db[(PostgreSQL)]
    ai --> llm["LLM provider"]
```

Next to these:

| Package | Holds |
|---------|-------|
| `api/impl/exception` | the exception mappers (404, 400, 409, 502 …), all answering with `ErrorResponses` |
| `branding` | `BrandingResource` (`/api/public/branding`, public): the band's name, colours and logo from config |
| `OidcConfigResource` | `/api/oidc-config.json` (public), read by the UI at startup |
| `storage` | picks the storage backend (`FileSystemWrapperResolver`), its readiness check, upload type policies |
| `metrics` | token usage and request metrics of the LLM calls (a LangChain4j listener) |

## Related

- [API Design](concepts/api-design.md) — how the shared-interface contract works
- [Storage & Deduplication](concepts/storage-and-deduplication.md) — the storage SPI
- [Access Control](concepts/access-control.md) — how reads are limited per caller (ADR-0021)
- [Technology Stack](tech-stack.md)
