# Quality & Security Checks

What runs automatically on pull requests, on `main` and on a schedule, and what blocks a merge.

## Pull requests

| Check | Where | Blocks merge |
|---|---|---|
| Formatting (Spotless, Palantir Java Format) + unit/`@QuarkusTest` tests incl. ArchUnit | `ci.yml` → Unit Tests | yes (required check) |
| UI: ESLint (`eslint.config.js`: angular-eslint incl. template accessibility, typescript-eslint), unit tests, production build (AOT templates, budgets) | `ci.yml` → UI Unit Tests | yes (required check) |
| Commit messages (Conventional Commits, `scripts/check-commit-msg.sh`) | `ci.yml` → Commit Message Lint | yes (required check) |
| CodeQL (Java, TypeScript, Actions workflows) | GitHub default setup | new alerts of severity *error* or security *high*+ |
| PMD (`.github/pmd/ruleset.xml`) | `pmd.yml` → code scanning | new alerts of severity *error* |
| zizmor: workflow security (template injection, credentials, cache poisoning, pinning; config `.github/zizmor.yml`) | `zizmor.yml` → code scanning | new alerts of severity *error* |
| ShellCheck, backup/restore and stack hardening tests | `scripts.yml` (only when `scripts/`, the prod compose file or images change) | no |

Both test jobs also report **coverage** (JaCoCo for `server`, incl. `@QuarkusTest`s via
`quarkus-jacoco`; Vitest for the UI) as a table in the run summary and the HTML report as an
artifact. It is deliberately not a gate: use it to find untested areas, not to hit a number.
Locally: `./mvnw test -pl server -am` → `server/target/site/jacoco/index.html`;
`npm test -- --coverage` → `ui/src/main/webui/coverage/sam/index.html`.

The gates are the `production branch` ruleset on `main` (repository settings): required status
checks plus code-scanning results; it also forbids force-pushes and deleting `main`.

### Architecture rules

`ArchitectureTest` (ArchUnit, `server`) runs with the unit tests; each rule says why in its
`because(..)`:

| Rule | Guards |
|---|---|
| `businessLayerMustNotUseJaxRs`, `classificationLayerMustNotUseJaxRs` | business code stays free of JAX-RS (exports return `ExportResult`) |
| `repositoriesMustNotBeTransactional`, `repositoryMethodsMustNotBeTransactional` | services own the transaction |
| `noLocalFileAccessToStoredFiles` | stored files only through the storage streams (local, S3, encrypted) |
| `queriesOnlyInRepositories` | every query in a named repository method, where the access readers apply |
| `sharedKnowsNoArea`, `downloadsSitOnTop` | `business.shared` is the base of every area and knows none; downloads build on documents, sheets and collections, which don't call back |
| `exportersGetPlainValues` | a format of "download my parts" gets the parts already filtered and can look nothing up itself ([ADR-0022](../decisions/adr-0022-parts-export-formats.md)) |
| `resourcesDoNotUseRepositories` | resources (`api.impl`) call services, which apply the access rules and name the files |
| `sheetsGoOutThroughForCaller` | sheets handed out marked and limited in one step (`SheetService.forCaller`) |
| `onlyThePoliciesReadEverything` | `SheetReader.WHOLE_ARCHIVE` / `MemberReader.ALL` only in the access policies |
| `roleChecksOnlyInSecurity` | `hasRole(..)` only in `security`; elsewhere `AccessContext` / `CurrentUserService.isLibrarianOrAdmin()` |
| `requestContextChecksOnlyInSecurity` | what happens without a caller is decided in `security` (and `FavoriteService`) |

The last four belong to the access model: [Access Control](access-control.md). In the UI, ESLint
forbids `x as unknown as T` (`no-restricted-syntax`): the generated model types UUIDs as
`string`; the few lines where it really differs from the wire format (`LocalDate`, `Duration`)
disable the rule and say why.

## On `main` and scheduled

- **Image scan** (`image-scan.yml`, Trivy): after CI publishes new images, i.e. after pushes to
  `main` and after the weekly rebuild of `main` on current base images (Monday). Scans
  `ghcr.io/fhm84/sam`, `sam-ui` and every third-party image in `docker-compose.prod.yml` for
  HIGH/CRITICAL CVEs that have a fix. Findings land in the Security tab (category
  `trivy:<image>`, dismissable there) and in the run's summary; the scan never fails the run,
  since vendors often lag behind upstream fixes. A finding in a third-party image means
  "bump the tag" (or wait for the vendor); one in our images usually means a newer base image,
  which the next build on `main` picks up. One in `usr/bin/caddy` is ours to fix: Go comes with
  the next build, a library with `go get <module>@<version> && go mod tidy` in `docker/caddy`.
  Parts of third-party images that the stack never runs or uses (`gosu`, Grafana's datasource
  plugins except Prometheus) are left out (`skip-files` / `skip-dirs`, with the reasons).
- **Dependabot**: weekly version updates for Maven, npm, GitHub Actions, Caddy (`docker/caddy`),
  the compose images and the `Dockerfile` base images, each release only after a 7-day cooldown;
  security updates as soon as an advisory appears.
- **CodeQL** weekly, **PMD** weekly (Tuesday).
- **Secret scanning** with push protection: a push containing a known token format is rejected.

## Workflow hygiene

- Actions are pinned to a commit SHA with the version as a comment (`@<sha> # v7.0.1`);
  Dependabot updates both. A moved or hijacked tag can't change what runs.
- `actions/checkout` runs with `persist-credentials: false`; no job pushes with the token.
- Jobs get only the permissions they need (`contents: read` by default).
- The jobs that publish images don't restore a dependency cache (cache poisoning).

## By hand

- OWASP Dependency-Check over Maven and npm (`dependency-check` skill): overlaps with
  Dependabot alerts, so it is not part of CI.

## Related

- [Security](security.md) — authentication and authorization
- [ADR-0012](../decisions/adr-0012-public-images-on-ghcr.md) — the published images
