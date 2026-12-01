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

## On `main` and scheduled

- **Image scan** (`image-scan.yml`, Trivy): after CI publishes new images, i.e. after pushes to
  `main` and after the weekly rebuild of `main` on current base images (Monday). Scans
  `ghcr.io/fhm84/sam`, `sam-ui` and every third-party image in `docker-compose.prod.yml` for
  HIGH/CRITICAL CVEs that have a fix. Findings land in the Security tab (category
  `trivy:<image>`, dismissable there) and in the run's summary; the scan never fails the run,
  since vendors often lag behind upstream fixes. A finding in a third-party image means
  "bump the tag" (or wait for the vendor); one in our images usually means a newer base image,
  which the next build on `main` picks up.
- **Dependabot**: weekly version updates for Maven, npm, GitHub Actions, the compose images and
  the `Dockerfile` base images, each release only after a 7-day cooldown; security updates as
  soon as an advisory appears.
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
